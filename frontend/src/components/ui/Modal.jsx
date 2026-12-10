import { useEffect, useId, useRef } from 'react';
import { useAuth } from '../../hooks/useAuth';
import Icon from './Icon';

export default function Modal({ open, onClose, title, children, footer, size = 'md', closeOnBackdrop = true }) {
  const { i } = useAuth();
  const dialog = useRef(null);
  const titleId = useId();
  const pointerDownOnBackdrop = useRef(false);

  useEffect(() => {
    const target = dialog.current;
    if (open && !target.open) target.showModal();
    if (!open && target.open) target.close();
  }, [open]);

  return (
    <dialog ref={dialog} className={`campus-dialog campus-dialog-${size}`} aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      onPointerDown={(event) => {
        pointerDownOnBackdrop.current = event.target === dialog.current;
      }}
      onClick={(event) => {
        if (closeOnBackdrop && pointerDownOnBackdrop.current && event.target === dialog.current) onClose?.();
      }}>
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="campus-icon-button" aria-label={i('campusCloseDialog')} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {open && <div className="campus-dialog-body">{children}</div>}
      {open && footer && <div className="campus-dialog-footer">{footer}</div>}
    </dialog>
  );
}
