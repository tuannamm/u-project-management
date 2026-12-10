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
    errors.title = 'Vui lòng nhập tiêu đề công việc.';
  } else if (title.length > 200) {
    errors.title = 'Tiêu đề tối đa 200 ký tự.';
  }

  if (description.length > 2000) {
    errors.description = 'Mô tả tối đa 2000 ký tự.';
  }

  if (input.estimate.trim() !== '') {
    const minutes = Number(input.estimate);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 100_000) {
      errors.estimate = 'Ước lượng phải là số nguyên từ 1 đến 100.000 phút.';
    }
  }

  const labels = parseTaskLabels(input.labels);
  if (labels.length > 10) {
    errors.labels = 'Tối đa 10 nhãn cho mỗi công việc.';
  } else if (labels.some((label) => label.length > 30)) {
    errors.labels = 'Mỗi nhãn tối đa 30 ký tự.';
  }

  return errors;
}
