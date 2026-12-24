import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';

/** Montre ce qui n'a pas marché (`context`, une phrase courte) et pourquoi. */
export function handleError(error, context = '') {
  console.error('Error:', error);

  const reason = plainError(error);
  toast.error(context || reason, {
    description: context ? reason : undefined,
    duration: 5000,
    action: {
      label: 'OK',
      onClick: () => {}
    }
  });

  return reason;
}

export function handleSuccess(message, action = null) {
  toast.success(message, {
    duration: 3000,
    action: action ? {
      label: action.label,
      onClick: action.onClick
    } : undefined
  });
}

export function handleWarning(message) {
  toast.warning(message, {
    duration: 4000
  });
}

export function handleInfo(message) {
  toast.info(message, {
    duration: 3000
  });
}