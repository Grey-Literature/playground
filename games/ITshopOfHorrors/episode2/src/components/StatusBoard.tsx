import { breached } from "@/game/containment";
import { SYSTEMS, type SystemId } from "@/game/types";

export default function StatusBoard({
  infected,
  hunger,
  queue,
  cpu,
  vcpu,
}: {
  infected: SystemId[];
  hunger: number;
  queue: number;
  cpu: number;
  vcpu: number;
}) {
  const down = breached(infected);
  return (
    <header className="rack">
      <div className="rack-top">
        <span className="vt rack-name">T3-CONSOLE</span>
        <span className="hunger" aria-label={`Minpin hunger ${hunger} of 5`}>
          MINPIN
          <span className="notches" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <i key={i} className={i < hunger ? "notch on" : "notch"} />
            ))}
          </span>
        </span>
      </div>
      <ul className="lamps">
        {SYSTEMS.map((system) => {
          const red = infected.includes(system.id);
          return (
            <li key={system.id} className={red ? "lamp red" : "lamp"}>
              <i className="led" aria-hidden="true" />
              <span>{system.label}</span>
              <span className="sr">{red ? "red" : "green"}</span>
            </li>
          );
        })}
      </ul>
      <p className={down ? "rack-foot bad" : "rack-foot"}>
        {down ? "THRESHOLD REACHED" : "CONTAINMENT HOLDING"}
        <span className={cpu > 90 ? "hot" : "ok"}>CPU {cpu}%  vCPU {vcpu}</span>
        <span>QUEUE {queue === 0 ? "CLEAR" : queue}</span>
      </p>
    </header>
  );
}
