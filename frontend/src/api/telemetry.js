import { useState, useEffect, useRef, useMemo } from 'react';
import { apiClient, getDeviceId } from './client';
import { loadPreferences } from '../utils/preferences';

const ACTIVE_STATUSES = new Set(['queued', 'downloading', 'paused']);

export function useTelemetry() {
  const [tasksById, setTasksById] = useState({});
  const [lastUpdate, setLastUpdate] = useState(null);
  const [connectionState, setConnectionState] = useState('connected');
  const autoSavedIdsRef = useRef(new Set());

  // Hydrate any currently queued, downloading, or paused tasks on initial mount
  useEffect(() => {
    let cancelled = false;
    apiClient
      .getDownloadsHistory()
      .then((items) => {
        if (cancelled || !Array.isArray(items)) return;
        const activeMap = {};
        for (const item of items) {
          if (item?.task_id && ACTIVE_STATUSES.has(item.status)) {
            activeMap[item.task_id] = item;
          }
        }
        if (Object.keys(activeMap).length > 0) {
          setTasksById((prev) => ({ ...activeMap, ...prev }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const deviceId = getDeviceId();
    const streamUrl = `/api/downloads/stream?device_id=${encodeURIComponent(deviceId)}`;
    const sse = new EventSource(streamUrl);

    sse.onopen = () => {
      setConnectionState('connected');
    };

    sse.onerror = () => {
      setConnectionState('reconnecting');
    };

    sse.addEventListener('progress', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (!data?.task_id) return;

        setConnectionState('connected');
        setTasksById((prev) => ({
          ...prev,
          [data.task_id]: data,
        }));
        setLastUpdate(Date.now());

        // Only auto-save to device when the user opted in, once per task, and never for Vault items
        if (
          data.status === 'finished' &&
          data.file_id &&
          !data.in_vault &&
          !autoSavedIdsRef.current.has(data.task_id)
        ) {
          const prefs = loadPreferences();
          if (prefs.autoSaveToDevice) {
            autoSavedIdsRef.current.add(data.task_id);
            const downloadUrl = `/api/files/${data.file_id}/download`;
            const link = document.createElement('a');
            link.href = downloadUrl;
            link.setAttribute('download', data.filename || 'video.mp4');
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }
        }
      } catch (err) {
        console.error('SSE parse error:', err);
      }
    });

    return () => sse.close();
  }, []);

  const activeTasks = useMemo(() => {
    const list = Object.values(tasksById).filter((t) => ACTIVE_STATUSES.has(t.status));
    const order = { downloading: 0, paused: 1, queued: 2 };
    return list.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
  }, [tasksById]);

  const activeTask = activeTasks[0] || null;

  return {
    activeTask,
    activeTasks,
    tasksById,
    lastUpdate,
    connectionState,
  };
}
