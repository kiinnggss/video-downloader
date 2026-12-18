import os
import shutil
import uuid
import time
import threading
import asyncio
from pathlib import Path
from typing import Dict, Any, AsyncGenerator, Optional
import yt_dlp
from app.models import DownloadRequest, DownloadTask, MediaFile
from app.db import save_task, save_media_file, get_task
from app.config import PUBLIC_STORAGE, VAULT_STORAGE, DB_PATH, get_ytdlp_proxy
from app.services.cookies import get_cookie_path
from app.services.errors import format_extraction_error
from app.services.patches import apply_extractor_patches, discover_media_from_page

apply_extractor_patches()

active_subscribers = []
lock = threading.Lock()

class DownloadCancelledException(Exception):
    pass

class DownloadController:
    def __init__(self, task_id: str, req: DownloadRequest):
        self.task_id = task_id
        self.req = req
        self.pause_event = threading.Event()
        self.pause_event.set()
        self.cancelled = False

controllers: Dict[str, DownloadController] = {}
controllers_lock = threading.Lock()
DOWNLOAD_SEMAPHORE = threading.BoundedSemaphore(2)

def get_controller(task_id: str) -> Optional[DownloadController]:
    with controllers_lock:
        return controllers.get(task_id)

def register_controller(task_id: str, req: DownloadRequest) -> DownloadController:
    ctrl = DownloadController(task_id, req)
    with controllers_lock:
        controllers[task_id] = ctrl
    return ctrl

def remove_controller(task_id: str):
    with controllers_lock:
        controllers.pop(task_id, None)

def pause_download(task_id: str, db_path: str = None) -> bool:
    ctrl = get_controller(task_id)
    if not ctrl:
        return False
    ctrl.pause_event.clear()
    task = get_task(task_id, db_path=db_path)
    if task:
        task.status = "paused"
        task.speed = "0 Mb/s"
        save_task(task, db_path=db_path)
        broadcast_telemetry(task.model_dump())
    return True

def resume_download(task_id: str, db_path: str = None) -> bool:
    ctrl = get_controller(task_id)
    if not ctrl:
        return False
    ctrl.pause_event.set()
    task = get_task(task_id, db_path=db_path)
    if task:
        task.status = "downloading"
        save_task(task, db_path=db_path)
        broadcast_telemetry(task.model_dump())
    return True

def cancel_download(task_id: str, db_path: str = None) -> bool:
    ctrl = get_controller(task_id)
    if not ctrl:
        task = get_task(task_id, db_path=db_path)
        if task and task.status not in ("finished", "cancelled", "error"):
            task.status = "cancelled"
            task.speed = "0 Mb/s"
            save_task(task, db_path=db_path)
            broadcast_telemetry(task.model_dump())
            return True
        return False
    ctrl.cancelled = True
    ctrl.pause_event.set()
    task = get_task(task_id, db_path=db_path)
    if task:
        task.status = "cancelled"
        task.speed = "0 Mb/s"
        save_task(task, db_path=db_path)
        broadcast_telemetry(task.model_dump())
    return True

def cleanup_partial_files(target_dir: Path, task_id: str):
    try:
        short_id = task_id[:8]
        if target_dir.exists():
            for p in target_dir.glob(f"*{short_id}*"):
                try:
                    if p.is_file():
                        p.unlink()
                except OSError:
                    pass
    except Exception:
        pass

def format_speed(bytes_per_sec: float) -> str:
    if not bytes_per_sec or bytes_per_sec <= 0:
        return "0 Mb/s"
    mbps = (bytes_per_sec * 8) / 1_000_000
    return f"{mbps:.2f} Mb/s"

def calculate_progress(downloaded: int, total: int) -> float:
    if not total or total <= 0:
        return 0.0
    return round((downloaded / total) * 100, 1)


def _build_video_format_selector(format_id: str) -> str:
    """Build a format selector preferring MP4/m4a streams before general fallbacks."""
    if format_id and format_id != "best":
        return (
            f"{format_id}[acodec=none]+bestaudio[ext=m4a]/"
            f"{format_id}[acodec=none]+bestaudio/"
            f"{format_id}/bestvideo+bestaudio/best"
        )
    return "bestvideo+bestaudio/best"


def _download_direct_media_if_valid(
    stream_url: str,
    target_path: str,
    headers: Optional[Dict[str, str]] = None,
    proxy: Optional[str] = None,
    progress_hook=None,
    title: str = "Downloaded Video",
) -> Optional[str]:
    """Downloads a direct video/audio stream when yt-dlp rejects a .php or extensionless URL."""
    import httpx

    req_headers = dict(headers or {})
    req_headers.setdefault(
        "User-Agent",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    )
    client_kwargs: Dict[str, Any] = {
        "headers": req_headers,
        "follow_redirects": True,
        "timeout": 120.0,
    }
    if proxy:
        client_kwargs["proxy"] = proxy

    try:
        with httpx.Client(**client_kwargs) as client:
            with client.stream("GET", stream_url) as resp:
                if resp.status_code not in (200, 206):
                    return None
                ctype = (resp.headers.get("content-type") or "").lower()
                if not (
                    ctype.startswith("video/")
                    or ctype.startswith("audio/")
                    or "octet-stream" in ctype
                ):
                    return None
                cl = resp.headers.get("content-length")
                total_bytes = int(cl) if cl and cl.isdigit() else 0
                downloaded = 0
                start_t = time.time()
                last_emit = 0.0
                with open(target_path, "wb") as f:
                    for chunk in resp.iter_bytes(chunk_size=131072):
                        if chunk:
                            f.write(chunk)
                            downloaded += len(chunk)
                            if progress_hook is not None:
                                now = time.time()
                                if now - last_emit >= 0.35:
                                    elapsed = max(0.05, now - start_t)
                                    speed = downloaded / elapsed
                                    eta = int((total_bytes - downloaded) / speed) if (total_bytes > downloaded and speed > 0) else None
                                    progress_hook({
                                        "status": "downloading",
                                        "downloaded_bytes": downloaded,
                                        "total_bytes": total_bytes,
                                        "speed": speed,
                                        "eta": eta,
                                        "info_dict": {"title": title},
                                    })
                                    last_emit = now
        if os.path.exists(target_path) and os.path.getsize(target_path) > 0:
            return target_path
    except DownloadCancelledException:
        try:
            if os.path.exists(target_path):
                os.remove(target_path)
        except OSError:
            pass
        raise
    except Exception:
        try:
            if os.path.exists(target_path):
                os.remove(target_path)
        except OSError:
            pass
    return None


def _pick_direct_format_from_info(info: Dict[str, Any], format_id: str, is_audio: bool) -> Optional[Dict[str, Any]]:
    """Selects the best direct HTTP format entry from an extracted yt-dlp info dict."""
    formats = info.get("formats") or []
    if not formats:
        if info.get("url"):
            return {"url": info["url"], "http_headers": info.get("http_headers")}
        return None

    if format_id and format_id != "best":
        for f in formats:
            if str(f.get("format_id")) == str(format_id) and f.get("url"):
                return f

    if is_audio:
        audio_fmts = [f for f in formats if f.get("vcodec") == "none" and f.get("url")]
        if audio_fmts:
            return audio_fmts[-1]

    http_fmts = [f for f in formats if f.get("url") and str(f.get("url")).startswith(("http://", "https://"))]
    if not http_fmts:
        return None
    http_fmts.sort(key=lambda f: (int(f.get("height") or 0), int(f.get("filesize") or 0)), reverse=True)
    return http_fmts[0]


def _resolve_downloaded_filepath(ydl, info: Dict[str, Any], is_audio: bool) -> str:
    """Resolve the final merged or converted file path produced by yt-dlp and ffmpeg."""
    filename = ydl.prepare_filename(info)
    req_dls = info.get("requested_downloads") or []
    if isinstance(req_dls, list) and req_dls and isinstance(req_dls[0], dict) and req_dls[0].get("filepath"):
        filename = req_dls[0]["filepath"]

    if is_audio:
        if not str(filename).lower().endswith(".mp3"):
            filename = str(filename).rsplit(".", 1)[0] + ".mp3"
    else:
        if not os.path.exists(str(filename)):
            mp4_candidate = str(Path(filename).with_suffix(".mp4"))
            if os.path.exists(mp4_candidate):
                filename = mp4_candidate

    return str(filename)

def broadcast_telemetry(payload: Dict[str, Any]):
    with lock:
        subs = list(active_subscribers)
    for q in subs:
        try:
            loop = getattr(q, "_loop", None)
            if loop and loop.is_running():
                loop.call_soon_threadsafe(q.put_nowait, payload)
            else:
                q.put_nowait(payload)
        except Exception:
            pass

def run_download_thread(task_id: str, req: DownloadRequest, db_path: str = None):
    ctrl = get_controller(task_id)
    if not ctrl:
        ctrl = register_controller(task_id, req)

    target_dir = VAULT_STORAGE if req.in_vault else (
        PUBLIC_STORAGE / "music" if req.is_audio else PUBLIC_STORAGE / "videos"
    )
    target_dir.mkdir(parents=True, exist_ok=True)
    outtmpl = str(target_dir / f"%(title)s-{task_id[:8]}.%(ext)s")

    last_db_save_time = 0.0
    last_saved_status = None
    last_known_title = "Downloading..."

    def progress_hook(d: Dict[str, Any]):
        nonlocal last_db_save_time, last_saved_status, last_known_title
        if ctrl.cancelled:
            raise DownloadCancelledException("Download cancelled by user")

        info_dict_pre = d.get("info_dict") or {}
        if info_dict_pre.get("title"):
            last_known_title = info_dict_pre["title"]

        while not ctrl.pause_event.is_set():
            if last_saved_status != "paused":
                task_paused = DownloadTask(
                    task_id=task_id,
                    url=req.url,
                    title=last_known_title,
                    status="paused",
                    progress=calculate_progress(int(d.get("downloaded_bytes") or 0), int(d.get("total_bytes") or d.get("total_bytes_estimate") or 0)),
                    speed="0 Mb/s",
                    downloaded_bytes=int(d.get("downloaded_bytes") or 0),
                    total_bytes=int(d.get("total_bytes") or d.get("total_bytes_estimate") or 0),
                    eta_seconds=None,
                    in_vault=req.in_vault,
                    format_id=req.format_id,
                    is_audio=req.is_audio,
                    device_id=req.device_id,
                )
                save_task(task_paused, db_path=db_path)
                broadcast_telemetry(task_paused.model_dump())
                last_saved_status = "paused"
            time.sleep(0.3)
            if ctrl.cancelled:
                raise DownloadCancelledException("Download cancelled by user")

        status = d.get("status") or "downloading"
        downloaded = int(d.get("downloaded_bytes") or 0)
        total = int(d.get("total_bytes") or d.get("total_bytes_estimate") or 0)
        info_dict = d.get("info_dict") or {}
        if total <= 0 and info_dict:
            dur = int(info_dict.get("duration") or 0)
            tbr = info_dict.get("tbr") or (info_dict.get("vbr") or 0) + (info_dict.get("abr") or 0)
            if tbr and dur > 0:
                total = int((tbr * 1000 / 8) * dur)
            elif dur > 0:
                total = int((2000 * 1000 / 8) * dur)

        speed_raw = d.get("speed", 0) or 0
        speed_str = format_speed(speed_raw)
        eta = d.get("eta")
        progress = calculate_progress(downloaded, total)

        task = DownloadTask(
            task_id=task_id,
            url=req.url,
            title=info_dict.get("title") or last_known_title,
            status=status,
            progress=progress,
            speed=speed_str,
            downloaded_bytes=downloaded,
            total_bytes=total,
            eta_seconds=int(eta) if eta is not None else None,
            in_vault=req.in_vault,
            format_id=req.format_id,
            is_audio=req.is_audio,
            device_id=req.device_id,
        )

        now = time.time()
        if status != last_saved_status or (now - last_db_save_time >= 1.0):
            save_task(task, db_path=db_path)
            last_db_save_time = now
            last_saved_status = status

        broadcast_telemetry(task.model_dump())

    from app.services.cookies import get_cookie_path
    from app.services.patches import apply_extractor_patches, discover_media_from_page

    apply_extractor_patches()

    cookie_file = get_cookie_path(req.device_id)

    ydl_opts = {
        "outtmpl": outtmpl,
        "progress_hooks": [progress_hook],
        "quiet": True,
        "no_warnings": True,
        "concurrent_fragment_downloads": 8,
        "buffersize": 1048576,
        "http_chunk_size": 10485760,
        "retries": 10,
        "fragment_retries": 10,
        "js_runtimes": {"node": {}},
        "http_headers": {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-us,en;q=0.5",
        },
        "extractor_args": {
            "youtube": {
                "player_client": ["default", "android_vr", "tv_simply"]
            },
            "tiktok": {
                "api": ["app", "web"]
            }
        },
    }
    proxy = get_ytdlp_proxy()
    if cookie_file:
        ydl_opts["cookiefile"] = cookie_file
    if proxy:
        ydl_opts["proxy"] = proxy

    try:
        from yt_dlp.networking.impersonate import ImpersonateTarget
        ydl_opts["impersonate"] = ImpersonateTarget.from_str("chrome")
    except Exception:
        pass

    if req.is_audio:
        ydl_opts["format"] = "bestaudio/best"
        ydl_opts["postprocessors"] = [{
            "key": "FFmpegExtractAudio",
            "preferredcodec": "mp3",
            "preferredquality": "192",
        }]
    else:
        ydl_opts["format"] = _build_video_format_selector(req.format_id)
        ydl_opts["merge_output_format"] = "mp4"

    acquired_slot = False
    try:
        while not acquired_slot:
            if ctrl.cancelled:
                raise DownloadCancelledException("Download cancelled by user")
            acquired_slot = DOWNLOAD_SEMAPHORE.acquire(timeout=0.25)
        if ctrl.cancelled:
            raise DownloadCancelledException("Download cancelled by user")

        info = None
        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(req.url, download=True) or {}
                filename = _resolve_downloaded_filepath(ydl, info, req.is_audio)
        except Exception as dl_err:
            # If yt-dlp rejected a .php redirected stream (e.g. KVS remote_control.php), grab the signed format URL and stream it directly
            if "extracted extension" in str(dl_err).lower():
                try:
                    meta_opts = dict(ydl_opts)
                    meta_opts["skip_download"] = True
                    meta_opts.pop("progress_hooks", None)
                    with yt_dlp.YoutubeDL(meta_opts) as ydl_meta:
                        meta_info = ydl_meta.extract_info(req.url, download=False) or {}
                    picked = _pick_direct_format_from_info(meta_info, req.format_id, req.is_audio)
                    if picked and picked.get("url"):
                        ext = "mp3" if req.is_audio else "mp4"
                        clean_title = "".join(
                            c for c in (meta_info.get("title") or "Downloaded Video")
                            if c.isalnum() or c in (" ", "-", "_")
                        ).strip()[:80] or "Downloaded Video"
                        direct_target = str(target_dir / f"{clean_title}-{task_id[:8]}.{ext}")
                        direct_headers = dict(ydl_opts.get("http_headers") or {})
                        if isinstance(picked.get("http_headers"), dict):
                            direct_headers.update(picked["http_headers"])
                        direct_headers.setdefault("Referer", req.url)
                        saved_direct = _download_direct_media_if_valid(
                            picked["url"],
                            direct_target,
                            headers=direct_headers,
                            proxy=proxy,
                            progress_hook=progress_hook,
                            title=meta_info.get("title") or "Downloaded Video",
                        )
                        if saved_direct:
                            info = {
                                "title": meta_info.get("title") or "Downloaded Video",
                                "thumbnail": meta_info.get("thumbnail"),
                                "duration": int(meta_info.get("duration") or 0),
                                "filesize": os.path.getsize(saved_direct),
                            }
                            filename = saved_direct
                except DownloadCancelledException:
                    raise
                except Exception:
                    pass

            if info is None:
                discovered = discover_media_from_page(req.url)
                if discovered and discovered.get("stream_url"):
                    candidates = discovered.get("candidate_streams") or [discovered["stream_url"]]
                    ydl_opts["http_headers"] = discovered.get("headers", ydl_opts.get("http_headers", {}))
                    last_sub_err = dl_err
                    for stream_url in candidates:
                        try:
                            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                                info = ydl.extract_info(stream_url, download=True) or {}
                                if not info.get("title") or info.get("title") in ("master", "index", "playlist"):
                                    info["title"] = discovered.get("title") or "Downloaded Video"
                                if not info.get("thumbnail"):
                                    info["thumbnail"] = discovered.get("thumbnail")
                                filename = _resolve_downloaded_filepath(ydl, info, req.is_audio)
                                last_sub_err = None
                                break
                        except DownloadCancelledException:
                            raise
                        except Exception as sub_err:
                            if "extracted extension" in str(sub_err).lower():
                                ext = "mp3" if req.is_audio else "mp4"
                                clean_title = "".join(
                                    c for c in (discovered.get("title") or "Downloaded Video")
                                    if c.isalnum() or c in (" ", "-", "_")
                                ).strip()[:80] or "Downloaded Video"
                                direct_target = str(target_dir / f"{clean_title}-{task_id[:8]}.{ext}")
                                saved_direct = _download_direct_media_if_valid(
                                    stream_url,
                                    direct_target,
                                    headers=ydl_opts.get("http_headers"),
                                    proxy=proxy,
                                    progress_hook=progress_hook,
                                    title=discovered.get("title") or "Downloaded Video",
                                )
                                if saved_direct:
                                    info = {
                                        "title": discovered.get("title") or "Downloaded Video",
                                        "thumbnail": discovered.get("thumbnail"),
                                        "duration": discovered.get("duration") or 0,
                                        "filesize": os.path.getsize(saved_direct),
                                    }
                                    filename = saved_direct
                                    last_sub_err = None
                                    break
                            last_sub_err = sub_err
                            continue
                    if last_sub_err is not None:
                        raise last_sub_err
                else:
                    raise dl_err

        filepath_str = str(filename)
        filesize = int(info.get("filesize") or 0)
        if not filesize and os.path.exists(filepath_str):
            try:
                filesize = os.path.getsize(filepath_str)
            except OSError:
                filesize = 0

        media = MediaFile(
            file_id=str(uuid.uuid4()),
            title=info.get("title", "Downloaded Video"),
            filename=Path(filename).name,
            filepath=filepath_str,
            category="music" if req.is_audio else "video",
            filesize=filesize,
            duration=int(info.get("duration") or 0),
            thumbnail=info.get("thumbnail"),
            in_vault=req.in_vault,
            device_id=req.device_id,
        )
        save_media_file(media, db_path=db_path)
        
        completed_task = DownloadTask(
            task_id=task_id,
            url=req.url,
            title=info.get("title", "Completed"),
            status="finished",
            progress=100.0,
            speed="0 Mb/s",
            downloaded_bytes=media.filesize,
            total_bytes=media.filesize,
            in_vault=req.in_vault,
            format_id=req.format_id,
            is_audio=req.is_audio,
            file_id=media.file_id,
            filename=media.filename,
            device_id=req.device_id,
        )
        save_task(completed_task, db_path=db_path)
        broadcast_telemetry(completed_task.model_dump())
    except DownloadCancelledException:
        cancelled_task = DownloadTask(
            task_id=task_id,
            url=req.url,
            title="Download Cancelled",
            status="cancelled",
            progress=0.0,
            speed="0 Mb/s",
            downloaded_bytes=0,
            total_bytes=0,
            in_vault=req.in_vault,
            format_id=req.format_id,
            is_audio=req.is_audio,
            device_id=req.device_id,
        )
        save_task(cancelled_task, db_path=db_path)
        broadcast_telemetry(cancelled_task.model_dump())
        cleanup_partial_files(target_dir, task_id)
    except Exception as e:
        failed_task = DownloadTask(
            task_id=task_id,
            url=req.url,
            title="Download Failed",
            status="error",
            progress=0.0,
            speed="0 Mb/s",
            downloaded_bytes=0,
            total_bytes=0,
            in_vault=req.in_vault,
            format_id=req.format_id,
            is_audio=req.is_audio,
            device_id=req.device_id,
            error_message=format_extraction_error(e),
        )
        save_task(failed_task, db_path=db_path)
        broadcast_telemetry(failed_task.model_dump())
        cleanup_partial_files(target_dir, task_id)
    finally:
        if acquired_slot:
            DOWNLOAD_SEMAPHORE.release()
        remove_controller(task_id)

def start_download(req: DownloadRequest, db_path: str = None) -> str:
    task_id = str(uuid.uuid4())
    register_controller(task_id, req)
    task = DownloadTask(
        task_id=task_id,
        url=req.url,
        title="Queued download...",
        status="queued",
        progress=0.0,
        speed="0 Mb/s",
        downloaded_bytes=0,
        total_bytes=0,
        in_vault=req.in_vault,
        format_id=req.format_id,
        is_audio=req.is_audio,
        device_id=req.device_id,
    )
    save_task(task, db_path=db_path)
    broadcast_telemetry(task.model_dump())
    t = threading.Thread(target=run_download_thread, args=(task_id, req, db_path), daemon=True)
    t.start()
    return task_id

async def subscribe_telemetry(device_id: Optional[str] = None) -> AsyncGenerator[Dict[str, Any], None]:
    loop = asyncio.get_running_loop()
    q = asyncio.Queue()
    q._loop = loop
    with lock:
        active_subscribers.append(q)
    try:
        while True:
            item = await q.get()
            if not device_id or not item.get("device_id") or item.get("device_id") == device_id:
                yield item
    finally:
        with lock:
            if q in active_subscribers:
                active_subscribers.remove(q)

async def pipe_media_stream(url: str, format_id: str = "best", is_audio: bool = False, device_id: Optional[str] = None) -> AsyncGenerator[bytes, None]:
    """Yields binary chunks of the media stream directly, verifying binary integrity."""
    import sys
    import httpx
    import tempfile

    apply_extractor_patches()
    cookie_file = get_cookie_path(device_id)

    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "format": "all",
        "extractor_args": {
            "youtube": {"player_client": ["default", "android_vr", "tv_simply"]},
            "tiktok": {"api": ["app", "web"]},
        },
        "js_runtimes": {"node": {}},
    }
    proxy = get_ytdlp_proxy()
    if cookie_file:
        ydl_opts["cookiefile"] = cookie_file
    if proxy:
        ydl_opts["proxy"] = proxy

    try:
        from yt_dlp.networking.impersonate import ImpersonateTarget
        ydl_opts["impersonate"] = ImpersonateTarget.from_str("chrome")
    except Exception:
        pass

    direct_url = None
    http_headers = None

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False) or {}
            formats = info.get("formats") or []
            target = None
            if format_id and format_id != "best":
                for f in formats:
                    if str(f.get("format_id")) == str(format_id):
                        target = f
                        break
            if not target and not is_audio:
                for f in reversed(formats):
                    if f.get("vcodec") != "none" and f.get("acodec") != "none" and f.get("url"):
                        target = f
                        break
                if not target and info.get("url"):
                    direct_url = info.get("url")
                    http_headers = info.get("http_headers")
            if target and not is_audio:
                proto = target.get("protocol") or ""
                if proto in ("http", "https") and target.get("vcodec") != "none" and target.get("acodec") != "none":
                    direct_url = target.get("url")
                    http_headers = target.get("http_headers")
    except Exception:
        pass

    # Try streaming direct URL only if verified 200 OK and not HTML text error
    direct_stream_succeeded = False
    if direct_url and not is_audio:
        headers = http_headers or {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
        }
        try:
            client_kwargs = {"headers": headers, "follow_redirects": True, "timeout": 60.0}
            if proxy:
                client_kwargs["proxy"] = proxy
            async with httpx.AsyncClient(**client_kwargs) as client:
                async with client.stream("GET", direct_url) as resp:
                    ctype = resp.headers.get("content-type", "").lower()
                    if resp.status_code == 200 and not ctype.startswith("text/"):
                        direct_stream_succeeded = True
                        async for chunk in resp.aiter_bytes(chunk_size=131072):
                            yield chunk
                        return
        except Exception:
            pass

    # If direct stream is unavailable or failed validation, download to temporary verified container
    ext = "mp3" if is_audio else "mp4"
    tmp_dir = Path(tempfile.mkdtemp(prefix="crystal_stream_"))
    outtmpl = str(tmp_dir / "media.%(ext)s")

    try:
        download_opts = {
            "outtmpl": outtmpl,
            "overwrites": True,
            "quiet": True,
            "no_warnings": True,
            "concurrent_fragment_downloads": 8,
            "buffersize": 1048576,
            "http_chunk_size": 10485760,
            "retries": 10,
            "fragment_retries": 10,
            "extractor_args": {
                "youtube": {"player_client": ["default", "android_vr", "tv_simply"]},
                "tiktok": {"api": ["app", "web"]},
            },
            "js_runtimes": {"node": {}},
        }
        if cookie_file:
            download_opts["cookiefile"] = cookie_file
        if proxy:
            download_opts["proxy"] = proxy
        try:
            from yt_dlp.networking.impersonate import ImpersonateTarget
            download_opts["impersonate"] = ImpersonateTarget.from_str("chrome")
        except Exception:
            pass

        if is_audio:
            download_opts["format"] = "bestaudio/best"
            download_opts["postprocessors"] = [{
                "key": "FFmpegExtractAudio",
                "preferredcodec": "mp3",
                "preferredquality": "192",
            }]
        else:
            download_opts["format"] = _build_video_format_selector(format_id)
            download_opts["merge_output_format"] = "mp4"

        def run_dl():
            try:
                with yt_dlp.YoutubeDL(download_opts) as ydl:
                    ydl.download([url])
            except Exception as dl_err:
                discovered = discover_media_from_page(url)
                if discovered and discovered.get("stream_url"):
                    candidates = discovered.get("candidate_streams") or [discovered["stream_url"]]
                    download_opts["http_headers"] = discovered.get("headers", download_opts.get("http_headers", {}))
                    last_sub_err = dl_err
                    for stream_url in candidates:
                        try:
                            with yt_dlp.YoutubeDL(download_opts) as ydl:
                                ydl.download([stream_url])
                            last_sub_err = None
                            break
                        except Exception as sub_err:
                            last_sub_err = sub_err
                            continue
                    if last_sub_err is not None:
                        raise last_sub_err
                else:
                    raise dl_err

        await asyncio.to_thread(run_dl)

        # Stream verified file from isolated temporary directory
        preferred_path = tmp_dir / f"media.{ext}"
        stream_file = None
        if preferred_path.exists() and preferred_path.stat().st_size > 0:
            stream_file = preferred_path
        else:
            candidates = [
                p
                for p in tmp_dir.iterdir()
                if p.is_file() and p.suffix.lower() not in {".part", ".ytdl"} and p.stat().st_size > 0
            ]
            if candidates:
                stream_file = max(candidates, key=lambda p: p.stat().st_size)

        if stream_file is not None:
            with open(stream_file, "rb") as f:
                while True:
                    chunk = await asyncio.to_thread(f.read, 131072)
                    if not chunk:
                        break
                    yield chunk
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


get_telemetry_stream = subscribe_telemetry
