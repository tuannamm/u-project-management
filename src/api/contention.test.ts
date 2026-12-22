import i18n from '../i18n';
import { ApiError } from './apiClient';
import { errorMessage } from './errorMessage';

it.each([['en', 'This item is busy. Please try again.'], ['vi', 'Dữ liệu đang được cập nhật. Vui lòng thử lại.']])(
  'shows contention message in %s', async (language, message) => {
    const previous = i18n.language;
    try {
      await i18n.changeLanguage(language);
      expect(errorMessage(new ApiError({ status: 503, code: 'WRITE_CONTENTION' }))).toBe(message);
    } finally { await i18n.changeLanguage(previous); }
  });
