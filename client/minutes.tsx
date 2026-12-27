import type { ReactElement } from "react";
import { useEffect, useState } from "react";

const minute = 60 * 1000;

interface EachMinuteProps {
  // By the time, in milliseconds since 1970.
  children: (now: number) => ReactElement;
}

// What says how long ago something was, by the time as of when it first showed, and then of each minute
// after.
export function EachMinute({ children }: EachMinuteProps): ReactElement {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, minute);

    return () => {
      clearInterval(timer);
    };
  }, []);

  return <>{children(now)}</>;
}
