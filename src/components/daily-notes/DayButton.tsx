'use client';

import { formatDayShort, formatDayNum, isToday, isSameDay } from '@/lib/dates';

type Props = {
  date: Date;
  selected: Date | null;
  onSelect: (d: Date) => void;
};

export default function DayButton({ date, selected, onSelect }: Props) {
  const today = isToday(date);
  const active = selected ? isSameDay(date, selected) : false;

  let cls = 'day-btn';
  if (today && active) cls += ' today-active';
  else if (today) cls += ' today';
  else if (active) cls += ' active';

  return (
    <button className={cls} onClick={() => onSelect(date)}>
      <span className="day-btn-label">{formatDayShort(date)}</span>
      <span className="day-btn-num">{formatDayNum(date)}</span>
    </button>
  );
}
