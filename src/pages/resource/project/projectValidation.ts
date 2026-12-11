import i18n from '../../../i18n';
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
    errors.key = i18n.t('projects:keyMissing');
  } else if (!PROJECT_KEY_PATTERN.test(key)) {
    errors.key = i18n.t('projects:keyInvalid');
  }

  if (!name) {
    errors.name = i18n.t('projects:nameMissing');
  } else if (name.length > 100) {
    errors.name = i18n.t('projects:nameTooLong');
  }

  if (description.length > 2000) {
    errors.description = i18n.t('projects:descriptionTooLong');
  }

  if (!input.typeId) {
    errors.typeId = i18n.t('projects:typeMissing');
  }

  if (!input.managerId.trim()) {
    errors.managerId = i18n.t('projects:managerMissing');
  }

  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    errors.endDate = i18n.t('projects:endBeforeStart');
  }

  if (input.budgetHours.trim() !== '') {
    const parsed = Number(input.budgetHours);
    if (!isQuarterHour(parsed)) {
      errors.budgetHours = i18n.t('projects:invalidBudget');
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
    errors.name = i18n.t('projects:nameMissing');
  } else if (name.length > 100) {
    errors.name = i18n.t('projects:nameTooLong');
  }

  if (description.length > 2000) {
    errors.description = i18n.t('projects:descriptionTooLong');
  }

  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    errors.endDate = i18n.t('projects:endBeforeStart');
  }

  return errors;
}
