import i18n from '../../../i18n';
export interface TaskFormState {
  title: string;
  description: string;
  estimate: string;
  labels: string;
}

export type TaskFormErrors = Partial<Record<keyof TaskFormState, string>>;

export function parseTaskLabels(raw: string): string[] {
  return raw
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);
}

export function validateTaskForm(input: TaskFormState): TaskFormErrors {
  const errors: TaskFormErrors = {};
  const title = input.title.trim();
  const description = input.description.trim();

  if (!title) {
    errors.title = i18n.t('tasks:titleMissing');
  } else if (title.length > 200) {
    errors.title = i18n.t('tasks:titleTooLong');
  }

  if (description.length > 2000) {
    errors.description = i18n.t('tasks:descriptionTooLong');
  }

  if (input.estimate.trim() !== '') {
    const minutes = Number(input.estimate);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 100_000) {
      errors.estimate = i18n.t('tasks:estimateInvalid');
    }
  }

  const labels = parseTaskLabels(input.labels);
  if (labels.length > 10) {
    errors.labels = i18n.t('tasks:tooManyLabels');
  } else if (labels.some((label) => label.length > 30)) {
    errors.labels = i18n.t('tasks:labelTooLong');
  }

  return errors;
}
