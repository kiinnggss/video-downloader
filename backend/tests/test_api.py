import json
import os
import tempfile
from unittest.mock import patch
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.models import InspectResponse, FormatOption, MediaFile
from app.db import save_media_file, init_db
from app.services.vault import generate_vault_token

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True)
def setup_test_environment(tmp_path, monkeypatch):
    test_db = tmp_path / "test_api.db"
    monkeypatch.setattr("app.config.DB_PATH", test_db)
    monkeypatch.setattr("app.db.DB_PATH", test_db)
    init_db(str(test_db))
    yield


async def test_inspect_endpoint():
    mock_resp = InspectResponse(
        url="https://vimeo.com/12345",
        title="Nature Beauty",
        author="John Den",
        duration=180,
        thumbnail="https://example.com/thumb.jpg",
        formats=[
            FormatOption(format_id="22", resolution="720p", ext="mp4", note="HD")
        ]
    )
    with patch("app.main.extract_video_info", return_value=mock_resp):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/inspect", json={"url": "https://vimeo.com/12345"})
            assert res.status_code == 200
            data = res.json()
            assert data["title"] == "Nature Beauty"
            assert data["author"] == "John Den"
            assert len(data["formats"]) == 1


async def test_inspect_endpoint_error():
    with patch("app.main.extract_video_info", side_effect=RuntimeError("Extraction failed")):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/inspect", json={"url": "https://invalid-video.com"})
            assert res.status_code == 422
            data = res.json()
            assert "Extraction failed" in data["detail"]


async def test_create_download_endpoint():
    with patch("app.main.start_download", return_value="test-task-123"):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            payload = {
                "url": "https://vimeo.com/12345",
                "format_id": "22",
                "is_audio": False,
                "in_vault": False,
            }
            res = await ac.post("/api/downloads", json=payload)
            assert res.status_code == 200
            data = res.json()
            assert data["task_id"] == "test-task-123"
            assert data["status"] == "queued"


async def test_download_pause_resume_cancel_endpoints():
    with patch("app.main.pause_download", side_effect=lambda tid: tid == "task-active"), \
         patch("app.main.resume_download", side_effect=lambda tid: tid == "task-active"), \
         patch("app.main.cancel_download", side_effect=lambda tid: tid == "task-active"):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            # Test pause success and 404
            res_pause = await ac.post("/api/downloads/task-active/pause")
            assert res_pause.status_code == 200
            assert res_pause.json()["status"] == "paused"

            res_pause_404 = await ac.post("/api/downloads/task-nonexistent/pause")
            assert res_pause_404.status_code == 404

            # Test resume success and 404
            res_resume = await ac.post("/api/downloads/task-active/resume")
            assert res_resume.status_code == 200
            assert res_resume.json()["status"] == "downloading"

            res_resume_404 = await ac.post("/api/downloads/task-nonexistent/resume")
            assert res_resume_404.status_code == 404

            # Test cancel success and 404
            res_cancel = await ac.post("/api/downloads/task-active/cancel")
            assert res_cancel.status_code == 200
            assert res_cancel.json()["status"] == "cancelled"

            res_cancel_404 = await ac.post("/api/downloads/task-nonexistent/cancel")
            assert res_cancel_404.status_code == 404


async def test_create_download_endpoint_error():
    with patch("app.main.start_download", side_effect=RuntimeError("Queue failed")):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            payload = {
                "url": "https://vimeo.com/12345",
                "format_id": "22",
                "is_audio": False,
                "in_vault": False,
            }
            res = await ac.post("/api/downloads", json=payload)
            assert res.status_code == 500
            data = res.json()
            assert "Queue failed" in data["detail"]


async def test_stream_telemetry_endpoint():
    async def mock_telemetry(device_id=None):
        yield {"task_id": "t1", "progress": 55.5, "status": "downloading", "device_id": device_id}

    with patch("app.main.subscribe_telemetry", side_effect=mock_telemetry):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            async with ac.stream("GET", "/api/downloads/stream") as res:
                assert res.status_code == 200
                found_event = False
                found_data = False
                async for line in res.aiter_lines():
                    if "event: progress" in line:
                        found_event = True
                    if "55.5" in line:
                        found_data = True
                        break
                assert found_event
                assert found_data


async def test_get_files_endpoint():
    media1 = MediaFile(
        file_id="f1",
        title="Video 1",
        filename="v1.mp4",
        filepath="/tmp/v1.mp4",
        category="video",
        filesize=1024,
        duration=60,
        thumbnail=None,
        in_vault=False,
    )
    media2 = MediaFile(
        file_id="f2",
        title="Audio 1",
        filename="a1.mp3",
        filepath="/tmp/a1.mp3",
        category="music",
        filesize=512,
        duration=30,
        thumbnail=None,
        in_vault=False,
    )
    media_vault = MediaFile(
        file_id="f3",
        title="Vault Video",
        filename="vault.mp4",
        filepath="/tmp/vault.mp4",
        category="video",
        filesize=2048,
        duration=90,
        thumbnail=None,
        in_vault=True,
    )
    save_media_file(media1)
    save_media_file(media2)
    save_media_file(media_vault)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/api/files")
        assert res.status_code == 200
        data = res.json()
        assert len(data) == 2
        file_ids = [item["file_id"] for item in data]
        assert "f1" in file_ids
        assert "f2" in file_ids
        assert "f3" not in file_ids

        res_filtered = await ac.get("/api/files?category=music")
        assert res_filtered.status_code == 200
        data_filtered = res_filtered.json()
        assert len(data_filtered) == 1
        assert data_filtered[0]["file_id"] == "f2"


async def test_stream_media_endpoint(tmp_path):
    sample_file = tmp_path / "sample.mp4"
    sample_file.write_bytes(b"0123456789abcdef" * 100)

    media = MediaFile(
        file_id="stream-test-1",
        title="Sample Video",
        filename="sample.mp4",
        filepath=str(sample_file),
        category="video",
        filesize=sample_file.stat().st_size,
        duration=10,
        in_vault=False,
    )
    save_media_file(media)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get(f"/api/files/{media.file_id}/stream")
        assert res.status_code == 200
        assert len(res.content) == sample_file.stat().st_size

        range_res = await ac.get(
            f"/api/files/{media.file_id}/stream",
            headers={"Range": "bytes=0-15"},
        )
        assert range_res.status_code == 206
        assert len(range_res.content) == 16


async def test_stream_media_not_found():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/api/files/nonexistent-id/stream")
        assert res.status_code == 404
        assert res.json()["detail"] == "Media not found"


async def test_download_media_endpoint(tmp_path):
    sample_file = tmp_path / "download_me.mp4"
    sample_file.write_bytes(b"content-to-download")

    media = MediaFile(
        file_id="download-test-1",
        title="Download Video",
        filename="download_me.mp4",
        filepath=str(sample_file),
        category="video",
        filesize=len(b"content-to-download"),
        duration=5,
        in_vault=False,
    )
    save_media_file(media)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get(f"/api/files/{media.file_id}/download")
        assert res.status_code == 200
        assert res.content == b"content-to-download"


async def test_download_media_not_found():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/api/files/nonexistent-download/download")
        assert res.status_code == 404
        assert res.json()["detail"] == "File not found"


async def test_vault_unlock_endpoint():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post("/api/vault/unlock", json={"pin": "1234"})
        assert res.status_code == 200
        data = res.json()
        assert "token" in data
        assert data["expires_in"] == 1800


async def test_vault_unlock_invalid_pin():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post("/api/vault/unlock", json={"pin": "wrong-pin"})
        assert res.status_code == 401
        assert res.json()["detail"] == "Invalid PIN"


async def test_vault_files_endpoint():
    token = generate_vault_token()
    vault_media = MediaFile(
        file_id="vault-file-1",
        title="Secret Video",
        filename="secret.mp4",
        filepath="/tmp/secret.mp4",
        category="video",
        filesize=1024,
        duration=45,
        in_vault=True,
    )
    save_media_file(vault_media)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res_unauthorized = await ac.get("/api/vault/files")
        assert res_unauthorized.status_code == 401
        assert res_unauthorized.json()["detail"] == "Vault locked"

        res_invalid = await ac.get("/api/vault/files", headers={"Authorization": "Bearer bad-token"})
        assert res_invalid.status_code == 401
        assert res_invalid.json()["detail"] == "Vault locked"

        res_authorized = await ac.get("/api/vault/files", headers={"Authorization": f"Bearer {token}"})
        assert res_authorized.status_code == 200
        data = res_authorized.json()
        assert len(data) == 1
        assert data[0]["file_id"] == "vault-file-1"


async def test_vault_stream_and_download_requires_auth(tmp_path):
    media_path = tmp_path / "secret.mp4"
    media_path.write_bytes(b"A" * 1024)
    vault_media = MediaFile(
        file_id="vault-stream-1",
        title="Protected Media",
        filename="secret.mp4",
        filepath=str(media_path),
        category="video",
        filesize=1024,
        duration=30,
        in_vault=True,
    )
    save_media_file(vault_media)

    token = generate_vault_token()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # Stream without auth -> 401
        res_stream_noauth = await ac.get("/api/files/vault-stream-1/stream")
        assert res_stream_noauth.status_code == 401

        # Stream with auth -> 200
        res_stream_auth = await ac.get("/api/files/vault-stream-1/stream", headers={"Authorization": f"Bearer {token}"})
        assert res_stream_auth.status_code == 200

        # Download without auth -> 401
        res_dl_noauth = await ac.get("/api/files/vault-stream-1/download")
        assert res_dl_noauth.status_code == 401

        # Download with auth -> 200
        res_dl_auth = await ac.get("/api/files/vault-stream-1/download", headers={"Authorization": f"Bearer {token}"})
        assert res_dl_auth.status_code == 200


async def test_inspect_drm_returns_403():
    with patch("app.main.extract_video_info", side_effect=RuntimeError("Encrypted media Widevine DRM error")):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/inspect", json={"url": "https://protected-drm.com/video"})
            assert res.status_code == 403
            assert "DRM-protected" in res.json()["detail"]


async def test_get_files_download_category_returns_all_downloads():
    f1 = MediaFile(file_id="f1", title="V1", filename="v1.mp4", filepath="/tmp/v1.mp4", category="video", filesize=500, duration=30)
    f2 = MediaFile(file_id="f2", title="M1", filename="m1.mp3", filepath="/tmp/m1.mp3", category="music", filesize=200, duration=20)
    save_media_file(f1)
    save_media_file(f2)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/api/files?category=download")
        assert res.status_code == 200
        data = res.json()
        assert len(data) >= 2


async def test_device_isolation_files():
    dev_a = "device-alpha-123"
    dev_b = "device-beta-456"

    f_a = MediaFile(file_id="fa1", title="Alpha Video", filename="fa1.mp4", filepath="/tmp/fa1.mp4", category="video", filesize=500, duration=30, device_id=dev_a)
    f_b = MediaFile(file_id="fb1", title="Beta Video", filename="fb1.mp4", filepath="/tmp/fb1.mp4", category="video", filesize=200, duration=20, device_id=dev_b)
    save_media_file(f_a)
    save_media_file(f_b)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # Request with device A header
        res_a = await ac.get("/api/files", headers={"X-Device-Id": dev_a})
        assert res_a.status_code == 200
        items_a = res_a.json()
        assert any(item["file_id"] == "fa1" for item in items_a)
        assert not any(item["file_id"] == "fb1" for item in items_a)

        # Request with device B header
        res_b = await ac.get("/api/files", headers={"X-Device-Id": dev_b})
        assert res_b.status_code == 200
        items_b = res_b.json()
        assert any(item["file_id"] == "fb1" for item in items_b)
        assert not any(item["file_id"] == "fa1" for item in items_b)


async def test_stream_direct_download_endpoint():
    async def mock_pipe(url, format_id="best", is_audio=False, device_id=None):
        yield b"chunk-1"
        yield b"chunk-2"

    with patch("app.main.pipe_media_stream", side_effect=mock_pipe):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.get("/api/downloads/stream-direct?url=https://example.com/video&title=SampleVideo")
            assert res.status_code == 200
            assert "attachment; filename=\"SampleVideo.mp4\"" in res.headers["content-disposition"]
            content = await res.aread()
            assert content == b"chunk-1chunk-2"


async def test_cookie_management_endpoints():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        device_id = "test-device-cookies-1"
        headers = {"X-Device-Id": device_id}

        # 1. Initial status - no cookies
        res = await ac.get("/api/settings/cookies", headers=headers)
        assert res.status_code == 200
        assert res.json() == {"has_cookies": False}

        # 2. Save cookies
        cookie_text = "# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t1750000000\tSID\tsample_session\n"
        res = await ac.post("/api/settings/cookies", json={"cookies": cookie_text}, headers=headers)
        assert res.status_code == 200
        assert res.json()["has_cookies"] is True

        # 3. Status check after save
        res = await ac.get("/api/settings/cookies", headers=headers)
        assert res.status_code == 200
        assert res.json()["has_cookies"] is True

        # 4. Delete cookies
        res = await ac.delete("/api/settings/cookies", headers=headers)
        assert res.status_code == 200
        assert res.json()["has_cookies"] is False

        # 5. Status check after delete
        res = await ac.get("/api/settings/cookies", headers=headers)
        assert res.status_code == 200
        assert res.json()["has_cookies"] is False


async def test_keep_alive_endpoint():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/api/keepalive")
        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "alive"
        assert "timestamp" in data


async def test_inspect_endpoint_formats_geo_error():
    with patch(
        "app.main.extract_video_info",
        side_effect=RuntimeError("ERROR: [PornHub] xyz: This content is unavailable in your country"),
    ):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/inspect", json={"url": "https://www.pornhub.com/view_video.php?viewkey=xyz"})
            assert res.status_code == 422
            assert "Geo-restricted in the server region" in res.json()["detail"]


async def test_inspect_endpoint_drm_stays_403():
    with patch("app.main.extract_video_info", side_effect=RuntimeError("DRM protected Widevine stream")):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/inspect", json={"url": "https://example.com/drm"})
            assert res.status_code == 403
            assert "DRM-protected" in res.json()["detail"]


async def test_batch_download_and_clear_history_endpoints():
    from app.db import save_task
    from app.models import DownloadTask

    device_id = "dev-batch-1"
    with patch("app.main.start_download", side_effect=["t-1", "t-2"]) as mock_start:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post(
                "/api/downloads/batch",
                json={
                    "urls": [
                        "https://playvids.com/v/1",
                        "https://fpoxxx.com/v/2",
                        "https://playvids.com/v/1",
                        "not-a-url",
                    ],
                    "format_id": "best",
                    "is_audio": True,
                    "in_vault": True,
                },
                headers={"X-Device-Id": device_id},
            )
            assert res.status_code == 200
            data = res.json()
            assert data["count"] == 2
            assert data["task_ids"] == ["t-1", "t-2"]
            assert mock_start.call_count == 2

    save_task(DownloadTask(task_id="done-1", url="https://example.com/1", title="Done", status="finished", device_id=device_id))
    save_task(DownloadTask(task_id="active-1", url="https://example.com/2", title="Running", status="downloading", device_id=device_id))

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res_clear = await ac.delete("/api/downloads", headers={"X-Device-Id": device_id})
        assert res_clear.status_code == 200
        assert res_clear.json()["deleted"] == 1

        res_list = await ac.get("/api/downloads", headers={"X-Device-Id": device_id})
        assert res_list.status_code == 200
        ids = [t["task_id"] for t in res_list.json()]
        assert "done-1" not in ids
        assert "active-1" in ids


async def test_download_files_zip_endpoint(tmp_path):
    import io
    import zipfile

    f1 = tmp_path / "clip1.mp4"
    f2 = tmp_path / "clip2.mp4"
    f1.write_bytes(b"video-one")
    f2.write_bytes(b"video-two")

    save_media_file(MediaFile(file_id="z1", title="Clip 1", filename="clip1.mp4", filepath=str(f1), category="video", filesize=9, duration=5, in_vault=False))
    save_media_file(MediaFile(file_id="z2", title="Clip 2", filename="clip2.mp4", filepath=str(f2), category="video", filesize=9, duration=5, in_vault=False))

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post("/api/files/download-zip", json={"file_ids": ["z1", "z2"]})
        assert res.status_code == 200
        assert res.headers["content-type"] == "application/zip"
        with zipfile.ZipFile(io.BytesIO(res.content), "r") as zf:
            names = sorted(zf.namelist())
            assert names == ["clip1.mp4", "clip2.mp4"]
            assert zf.read("clip1.mp4") == b"video-one"


def test_prioritize_streams_deprioritizes_previews():
    from app.services.patches import _prioritize_streams

    streams = [
        "https://cdn.example.com/thumbs/12345_preview.mp4",
        "https://cdn.example.com/videos_screenshots/12345/preview.mp4",
        "https://cdn.example.com/videos/12345/main.mp4",
        "https://cdn.example.com/videos/12345/main_720p.mp4/?v-acctoken=abc",
        "https://cdn.example.com/videos/12345/master.m3u8",
    ]
    ordered = _prioritize_streams(streams)
    assert ordered[0] == "https://cdn.example.com/videos/12345/master.m3u8"
    assert ordered[1] == "https://cdn.example.com/videos/12345/main_720p.mp4/?v-acctoken=abc"
    assert all("preview" not in u for u in ordered)
    assert _prioritize_streams(["https://cdn.example.com/get_file/11/968767_preview.mp4"]) == []


def test_format_extraction_error_handles_unusual_php_extension():
    from app.services.errors import format_extraction_error

    msg = format_extraction_error(
        "ERROR: The extracted extension ('php') is unusual and will be skipped for safety reasons."
    )
    assert "github.com/yt-dlp" not in msg
    assert "playable video stream" in msg








