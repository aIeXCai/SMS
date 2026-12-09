export default function AddPageStyles() {
  return (
    <style jsx global>{`
      .form-card {
        background: #ffffff;
        border: 1px solid var(--ui-line);
        border-radius: var(--ui-radius);
        box-shadow: var(--ui-shadow);
        overflow: visible;
        margin-bottom: 1.25rem;
      }
      .form-card-header {
        padding: 0.9rem 1.15rem;
        border-bottom: 1px solid var(--ui-line);
        border-radius: var(--ui-radius) var(--ui-radius) 0 0;
      }
      .form-card-header h5 {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        font-size: 0.93rem;
        font-weight: 700;
        color: var(--ui-ink);
      }
      .form-card-header h5 svg {
        color: var(--ui-brand);
      }
      .form-card-body {
        padding: 1.25rem 1.15rem 1.15rem;
        overflow: visible;
      }
      .help-alert {
        display: flex;
        align-items: flex-start;
        gap: 9px;
        background: #f3f9ff;
        border: 1px solid #cfe7f9;
        border-radius: 12px;
        color: #1e5f96;
        padding: 0.75rem 1rem;
        margin-bottom: 1rem;
        font-size: 0.83rem;
        line-height: 1.55;
      }
      .btn-save,
      .btn-cancel {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        height: 38px;
        padding: 0 18px;
        border: 1px solid transparent;
        border-radius: 11px;
        font-size: 0.85rem;
        font-weight: 600;
        text-decoration: none;
        cursor: pointer;
        transition: transform 0.16s ease, box-shadow 0.16s ease, background-color 0.16s ease;
      }
      .btn-save {
        background: linear-gradient(135deg, #01876c, #02a888);
        color: #ffffff;
        box-shadow: 0 8px 18px -10px rgba(1, 135, 108, 0.75);
      }
      .btn-save:hover:not(:disabled) {
        transform: translateY(-1px);
        box-shadow: 0 12px 24px -12px rgba(1, 135, 108, 0.8);
        color: #ffffff;
      }
      .btn-save:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }
      .btn-cancel {
        background: #ffffff;
        color: var(--ui-ink-2);
        border-color: var(--ui-line-strong);
      }
      .btn-cancel:hover {
        color: var(--ui-brand);
        border-color: var(--ui-brand);
        background: var(--ui-brand-soft);
      }
    `}</style>
  );
}
