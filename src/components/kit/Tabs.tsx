import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { cx } from '../cx';

export interface TabItem {
  /** Đường dẫn của tab; tab sáng khi URL nằm trong nhánh này (kể cả trang chi tiết). */
  to: string;
  label: ReactNode;
}

/**
 * Tabs theo WAI-ARIA: mỗi tab là một NavLink nên trạng thái nằm trong URL.
 * Roving tabindex: chỉ tab đang chọn nằm trong thứ tự Tab; mũi tên/Home/End đổi tab (đổi route).
 * Tabs tự render panel (`children`) với `role="tabpanel"` + `aria-labelledby` trỏ vào tab đang chọn,
 * để trình đọc màn hình đọc được tên panel.
 */
export function Tabs({
  items,
  label,
  activePath,
  children,
}: {
  items: TabItem[];
  label: string;
  activePath: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const prefix = useId();
  const tabId = (index: number) => `${prefix}-tab-${index}`;
  const panelId = `${prefix}-panel`;
  const refs = useRef<Array<HTMLAnchorElement | null>>([]);
  const isActive = (to: string) =>
    activePath === to || activePath.startsWith(`${to}/`);
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => isActive(item.to)),
  );

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const last = items.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? (activeIndex + 1) % items.length
        : event.key === 'ArrowLeft'
          ? (activeIndex - 1 + items.length) % items.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    navigate(items[next].to);
    refs.current[next]?.focus();
  }

  return (
    <>
      <div
        role="tablist"
        aria-label={label}
        className="dtx-tabs"
        onKeyDown={onKeyDown}
      >
        {items.map((item, index) => {
          const active = index === activeIndex;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              ref={(node) => {
                refs.current[index] = node;
              }}
              id={tabId(index)}
              role="tab"
              aria-current={active ? 'page' : false}
              aria-selected={active}
              aria-controls={panelId}
              tabIndex={active ? 0 : -1}
              className={cx('dtx-tab', active && 'dtx-tab--active')}
            >
              {item.label}
            </NavLink>
          );
        })}
      </div>
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(activeIndex)}>
        {children}
      </div>
    </>
  );
}
