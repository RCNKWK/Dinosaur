export function setupInput(canvas: HTMLCanvasElement, onJump: () => void): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (!e.repeat && !['INPUT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement?.tagName ?? '')) {
        e.preventDefault();
        onJump();
      }
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.target === canvas) {
      e.preventDefault();
      onJump();
    }
  };

  window.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('pointerdown', onPointerDown);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('pointerdown', onPointerDown);
  };
}
