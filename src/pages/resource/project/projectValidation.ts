import { isQuarterHour } from './budgetMath';

export interface CreateProjectFormState {
  key: string;
  name: string;
  description: string;
  managerId: string;
  startDate: string;
  endDate: string;
  budgetHours: string;
  typeId: string;
}

export type CreateProjectErrors = Partial<Record<keyof CreateProjectFormState, string>>;

const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

export function validateCreateProject(input: CreateProjectFormState): CreateProjectErrors {
  const errors: CreateProjectErrors = {};
  const key = input.key.trim().toUpperCase();
  const name = input.name.trim();
  const description = input.description.trim();

  if (!key) {
    errors.key = 'Vui lòng nhập mã dự án.';
  } else if (!PROJECT_KEY_PATTERN.test(key)) {
    errors.key = 'Mã dự án gồm 2–10 ký tự chữ/số và bắt đầu bằng chữ cái.';
  }

  if (!name) {
    errors.name = 'Vui lòng nhập tên dự án.';
  } else if (name.length > 100) {
    errors.name = 'Tên dự án tối đa 100 ký tự.';
  }

  if (description.length > 2000) {
    errors.description = 'Mô tả tối đa 2000 ký tự.';
  }

  if (!input.typeId) {
    errors.typeId = 'Vui lòng chọn loại dự án.';
  }

  if (!input.managerId.trim()) {
    errors.managerId = 'Vui lòng chọn quản lý dự án.';
  }

  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    errors.endDate = 'Ngày kết thúc không được trước ngày bắt đầu.';
  }

  if (input.budgetHours.trim() !== '') {
    const parsed = Number(input.budgetHours);
    if (!isQuarterHour(parsed)) {
      errors.budgetHours = 'Ngân sách giờ phải từ 0,25 đến 1.000.000 và là bội số của 0,25.';
    }
  }

  return errors;
}

export interface EditProjectFormState {
  name: string;
  description: string;
  startDate: string;
  endDate: string;
}

export type EditProjectErrors = Partial<Record<keyof EditProjectFormState, string>>;

export function validateEditProject(input: EditProjectFormState): EditProjectErrors {
  const errors: EditProjectErrors = {};
  const name = input.name.trim();
  const description = input.description.trim();

  if (!name) {
    errors.name = 'Vui lòng nhập tên dự án.';
  } else if (name.length > 100) {
    errors.name = 'Tên dự án tối đa 100 ký tự.';
  }

  if (description.length > 2000) {
    errors.description = 'Mô tả tối đa 2000 ký tự.';
  }

  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    errors.endDate = 'Ngày kết thúc không được trước ngày bắt đầu.';
  }

  return errors;
}
