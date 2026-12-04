import { useEffect, useState } from 'react';

export interface DialogRequest {
  kind: 'alert' | 'confirm' | 'prompt';
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  expectedText?: string;
  placeholder?: string;
  resolve: (result: boolean | string | null) => void;
}

export function DialogModal({
  dialog,
  onClose,
}: {
  dialog: DialogRequest | null;
  onClose: () => void;
}) {
  const [inputVal, setInputVal] = useState('');

  useEffect(() => {
    setInputVal('');
  }, [dialog]);

  if (!dialog) return null;

  const handleCancel = () => {
    dialog.resolve(dialog.kind === 'prompt' ? null : false);
    onClose();
  };

  const handleConfirm = () => {
    if (dialog.kind === 'prompt') {
      dialog.resolve(inputVal);
    } else {
      dialog.resolve(true);
    }
    onClose();
  };

  const canConfirmPrompt =
    dialog.kind !== 'prompt' ||
    !dialog.expectedText ||
    inputVal.trim() === dialog.expectedText;

  return (
    <div
      className="modal-back"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true">
        <h3>{dialog.title}</h3>
        <div
          style={{
            whiteSpace: 'pre-line',
            fontSize: '14px',
            lineHeight: 1.6,
            marginBottom: '14px',
          }}
        >
          {dialog.message}
        </div>
        {dialog.kind === 'prompt' && (
          <div className="field" style={{ marginBottom: '14px' }}>
            {dialog.expectedText && (
              <label>
                พิมพ์ <b>{dialog.expectedText}</b> เพื่อยืนยัน
              </label>
            )}
            <input
              autoFocus
              value={inputVal}
              placeholder={dialog.placeholder || dialog.expectedText || ''}
              onChange={(e) => setInputVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canConfirmPrompt) handleConfirm();
              }}
            />
          </div>
        )}
        <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
          {dialog.kind !== 'alert' && (
            <button type="button" className="secondary" onClick={handleCancel}>
              {dialog.cancelLabel || 'ยกเลิก'}
            </button>
          )}
          <button
            type="button"
            className={dialog.danger ? 'danger' : ''}
            disabled={!canConfirmPrompt}
            onClick={handleConfirm}
          >
            {dialog.confirmLabel || (dialog.kind === 'alert' ? 'ตกลง' : 'ยืนยัน')}
          </button>
        </div>
      </div>
    </div>
  );
}
