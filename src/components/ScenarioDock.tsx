import { Luggage, PlaneTakeoff, Umbrella, UtensilsCrossed } from 'lucide-react';
import type { Scenario, ScenarioId } from '../types/receptionist';

interface ScenarioDockProps {
  scenarios: Scenario[];
  activeScenarioId: ScenarioId;
  onSelectScenario: (scenario: Scenario) => void;
}

function ScenarioIcon({ icon }: { icon: Scenario['icon'] }) {
  const cls = 'w-5 h-5 text-light-primary shrink-0';
  switch (icon) {
    case 'luggage':
      return <Luggage className={cls} strokeWidth={1.8} aria-hidden="true" />;
    case 'umbrella':
      return <Umbrella className={cls} strokeWidth={1.8} aria-hidden="true" />;
    case 'utensils':
      return <UtensilsCrossed className={cls} strokeWidth={1.8} aria-hidden="true" />;
    case 'plane-takeoff':
      return <PlaneTakeoff className={cls} strokeWidth={1.8} aria-hidden="true" />;
  }
}

export function ScenarioDock({
  scenarios,
  activeScenarioId,
  onSelectScenario,
}: ScenarioDockProps) {
  return (
    <section
      aria-label="Receptionist demo scenarios"
      className="flex flex-col gap-gutter-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-gutter-md">
        <h2 className="font-headline text-headline-md text-light-on-surface">
          Choose a Receptionist Scenario
        </h2>
        <span className="font-body text-body-md text-light-on-surface-variant">
          Click any scenario to load its call flow
        </span>
      </div>

      <div
        id="scenario-dock"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch"
      >
        {scenarios.map((sc) => {
          const isActive = sc.id === activeScenarioId;
          return (
            <button
              key={sc.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelectScenario(sc)}
              className={`h-full text-left rounded-lg p-gutter-md cursor-pointer flex flex-col gap-gutter-xs transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 ${
                isActive
                  ? 'bg-light-surface-container border-2 border-light-primary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant hover:bg-light-surface-container-low'
              }`}
            >
              <div className="flex items-center gap-gutter-sm">
                <ScenarioIcon icon={sc.icon} />
                <h3 className="font-title text-title-md text-light-on-surface">
                  {sc.title}
                </h3>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {sc.subtitle}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
