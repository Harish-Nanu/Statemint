import type { ComponentChildren } from 'preact';
import { Icon } from '../ui/Icon';

export function TitleRow({ title, action }: { title: string; action?: ComponentChildren }) {
  return (
    <div class="title-row">
      <h1 class="page-title">{title}</h1>
      {action}
    </div>
  );
}

export function FormHeader({
  title,
  onBack,
  saveLabel = 'Save',
}: {
  title: string;
  onBack: () => void;
  saveLabel?: string;
}) {
  return (
    <header class="form-header">
      <button type="button" class="icon-btn" aria-label="Back" onClick={onBack}>
        <Icon name="chevronLeft" size={22} />
      </button>
      <h1 class="form-header__title">{title}</h1>
      <button type="submit" class="btn btn--primary btn--small">
        {saveLabel}
      </button>
    </header>
  );
}

export function EmptyPane({ text }: { text: string }) {
  return <p class="empty-pane">{text}</p>;
}

/** Stand-in for screens that later milestones build. */
export function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <div class="page">
      <TitleRow title={title} />
      <p class="note-italic placeholder-note">{text}</p>
    </div>
  );
}
