import { useCallback, useEffect, useRef, useState } from "react";

export function useApiData(fetcher, dependencyKey = "") {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  // refresh() reloads in the background: no loading state, and a failed refresh keeps the data on screen.
  const silentRef = useRef(false);

  useEffect(() => {
    let active = true;
    const silent = silentRef.current;
    silentRef.current = false;
    if (!silent) {
      setLoading(true);
      setError(null);
    }

    Promise.resolve()
      .then(() => fetcherRef.current())
      .then((result) => {
        if (active) {
          setData(result);
          if (silent) setError(null);
        }
      })
      .catch((err) => {
        if (active && !silent) setError(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [version, dependencyKey]);

  const reload = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);

  const refresh = useCallback(() => {
    silentRef.current = true;
    setVersion((current) => current + 1);
  }, []);

  return { data, loading, error, reload, refresh };
}
