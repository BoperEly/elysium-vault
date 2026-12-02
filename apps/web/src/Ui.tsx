import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { CircleAlert, Inbox, X } from 'lucide-react';

export function IconButton({ label, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {label:string}) {
  return <button type="button" {...props} className="icon-button" aria-label={label} title={label}>{children}</button>;
}

export function Status({ children, tone = 'neutral' }: {children:ReactNode; tone?:'neutral'|'good'|'warn'|'error'|'accent'}) {
  return <span className={'status status-'+tone}><i aria-hidden="true" />{children}</span>;
}

export function Empty({ title, children, error = false }: {title:string; children?:ReactNode; error?:boolean}) {
  return <div className="empty"><span className="empty-icon" aria-hidden="true">{error ? <CircleAlert /> : <Inbox />}</span>
    <strong>{title}</strong>{children && <div className="empty-description">{children}</div>}</div>;
}

export function Skeleton({ label, rows = 3 }: {label:string; rows?:number}) {
  return <div className="skeleton" role="status"><span>{label}</span>
    {Array.from({length:rows}, (_,i)=><div key={i} aria-hidden="true" />)}</div>;
}

export function Dialog({ title, onClose, children, kind = '' }: {title:string;onClose:()=>void;children:ReactNode;kind?:string}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return <dialog className={'dialog '+kind} ref={ref} aria-label={title} onCancel={event=>{event.preventDefault();onClose();}}>
    <div className="dialog-header"><h2>{title}</h2><IconButton label={'Close '+title.toLowerCase()} onClick={onClose}><X /></IconButton></div>
    <div className="dialog-body">{children}</div>
  </dialog>;
}

export function Brand({ name }: {name:string}) {
  return <a href="#landing" className="brand"><span className="brandmark" aria-hidden="true"><i /><i /></span>{name}</a>;
}

export function ReleaseLabels() {
  return <div className="release-labels" aria-label="Public release status">
    <Status tone="accent">Public Beta</Status><Status>Mainnet Read-Only</Status><Status tone="warn">Production Deposits Disabled</Status>
  </div>;
}
