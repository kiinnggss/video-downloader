import { useState, useEffect, useCallback, useRef } from 'react';

function supportsFinePointerMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return fine && !reduced;
}

export function useSpotlight() {
  const onMouseMove = useCallback((e) => {
    if (!supportsFinePointerMotion()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
  }, []);

  return { onMouseMove };
}

export function useMagneticButton(strength = 4) {
  const onMouseMove = useCallback(
    (e) => {
      if (!supportsFinePointerMotion() || e.currentTarget.disabled) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width - 0.5;
      const relY = (e.clientY - rect.top) / rect.height - 0.5;
      e.currentTarget.style.transform = `translate3d(${(relX * strength * 2).toFixed(2)}px, ${(
        relY *
        strength *
        2
      ).toFixed(2)}px, 0)`;
    },
    [strength]
  );

  const onMouseLeave = useCallback((e) => {
    e.currentTarget.style.transform = '';
  }, []);

  return { onMouseMove, onMouseLeave };
}

export function useTiltGlare(maxDeg = 3.5) {
  const onMouseMove = useCallback(
    (e) => {
      if (!supportsFinePointerMotion()) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const rotY = (px - 0.5) * maxDeg * 2;
      const rotX = (0.5 - py) * maxDeg * 2;
      e.currentTarget.style.transform = `perspective(900px) rotateX(${rotX.toFixed(
        2
      )}deg) rotateY(${rotY.toFixed(2)}deg)`;
      e.currentTarget.style.setProperty('--glare-x', `${(px * 100).toFixed(1)}%`);
      e.currentTarget.style.setProperty('--glare-y', `${(py * 100).toFixed(1)}%`);
    },
    [maxDeg]
  );

  const onMouseLeave = useCallback((e) => {
    e.currentTarget.style.transform = '';
  }, []);

  return { onMouseMove, onMouseLeave };
}

export function useScrollProgress() {
  const [state, setState] = useState({
    isScrolled: false,
    progress: 0,
    showBackToTop: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const y = window.scrollY || 0;
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      setState({
        isScrolled: y > 18,
        progress: Math.min(1, Math.max(0, y / maxScroll)),
        showBackToTop: y > 320,
      });
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return state;
}

export function useRevealOnScroll() {
  const ref = useRef(null);
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (visible || !ref.current || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -24px 0px', threshold: 0.05 }
    );

    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible]);

  return { ref, visible };
}
