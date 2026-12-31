import { useInterfaceText } from '../i18n/interfaceText';
import { useState } from 'react';

const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

type Timer = {
  timeToPlayInOneDay?: { enabled?: boolean; limitTime?: number };
  bedtime?: { enabled?: boolean; startingTime?: { hour?: number; minute?: number } };
};
type Rules = {
  timerMode?: string;
  dailyRegulations?: Timer;
  eachDayOfTheWeekRegulations?: Record<string, Timer>;
};

export function ParentalSchedule({ rules, change }: { rules: Rules; change: (rules: Rules) => void }) {
  const ui = useInterfaceText();
  const [day, select] = useState(days[0]);
  const weekly = rules.timerMode === 'EACH_DAY_OF_THE_WEEK';
  const timer = (weekly ? rules.eachDayOfTheWeekRegulations?.[day] : rules.dailyRegulations) ?? {};
  const limit = timer.timeToPlayInOneDay ?? {};
  const bed = timer.bedtime ?? {};
  const time = bed.startingTime ?? { hour: 21, minute: 0 };
  const set = (next: Timer) =>
    change(
      weekly
        ? { ...rules, eachDayOfTheWeekRegulations: { ...rules.eachDayOfTheWeekRegulations, [day]: next } }
        : { ...rules, dailyRegulations: next },
    );
  return (
    <>
      <label>
        {ui("ui.Schedule")}
        <select
          className="input"
          value={weekly ? 'EACH_DAY_OF_THE_WEEK' : 'DAILY'}
          onChange={(e) => change({ ...rules, timerMode: e.target.value })}
        >
          <option value="DAILY">{ui("ui.Every day")}</option>
          <option value="EACH_DAY_OF_THE_WEEK">{ui("ui.By weekday")}</option>
        </select>
      </label>
      {weekly && (
        <label>
          {ui("ui.Day")}
          <select className="input" value={day} onChange={(e) => select(e.target.value)}>
            {days.map((d) => (
              <option value={d} key={d}>
                {d[0].toUpperCase() + d.slice(1)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={!!limit.enabled}
          onChange={(e) =>
            set({ ...timer, timeToPlayInOneDay: { limitTime: 120, ...limit, enabled: e.target.checked } })
          }
        />{' '}
        {ui("ui.Daily play limit")}
      </label>
      {limit.enabled && (
        <label>
          {ui("ui.Minutes")}
          <input
            type="number"
            className="input"
            min={0}
            max={360}
            value={limit.limitTime ?? 120}
            onChange={(e) =>
              set({
                ...timer,
                timeToPlayInOneDay: {
                  ...limit,
                  limitTime: Math.max(0, Math.min(360, Math.trunc(Number(e.target.value)))),
                },
              })
            }
          />
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={!!bed.enabled}
          onChange={(e) => set({ ...timer, bedtime: { ...bed, enabled: e.target.checked, startingTime: time } })}
        />{' '}
        {ui("ui.Bedtime alarm")}
      </label>
      {bed.enabled && (
        <label>
          {ui("ui.Bedtime")}
          <input
            className="input"
            type="time"
            value={[time.hour ?? 21, time.minute ?? 0].map((n) => String(n).padStart(2, '0')).join(':')}
            onChange={(e) => {
              if (!e.target.value) return;
              const [hour, minute] = e.target.value.split(':').map(Number);
              set({ ...timer, bedtime: { ...bed, startingTime: { ...time, hour, minute } } });
            }}
          />
        </label>
      )}
    </>
  );
}
