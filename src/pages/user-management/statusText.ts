import i18n from '../../i18n';

const t = (key: string, options?: Record<string, unknown>) => i18n.t(`users:status.${key}`, options);

/** Texts for enable/disable actions shared by the user list and detail pages (resolved at read time so a language switch applies). */
export const STATUS_TEXT = {
  get filterLabel() { return t('filterLabel'); },
  get filters() {
    return [
      { value: 'all', label: t('all') },
      { value: 'enabled', label: t('active') },
      { value: 'disabled', label: t('inactive') },
    ];
  },
  get active() { return t('active'); },
  get inactive() { return t('inactive'); },
  get actions() { return t('actions'); },
  rowMenu: (username: string) => t('rowMenu', { username }),
  get disable() { return t('disable'); },
  get enable() { return t('enable'); },
  get self() { return t('self'); },
  disableTitle: (username: string) => t('disableTitle', { username }),
  enableTitle: (username: string) => t('enableTitle', { username }),
  get disableText() { return t('disableText'); },
  get enableText() { return t('enableText'); },
  get disabledDone() { return t('disabledDone'); },
  get enabledDone() { return t('enabledDone'); },
};
