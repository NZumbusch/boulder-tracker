/** Where the Phases page (phases and goals, `PhasePlanner`) opens: on a day, or on a goal. It opens over whatever screen asked for it, and Back returns there. */
export interface PhasesPageAt {
  /** A day to bring into view: selects the phase on it, or offers to start one. */
  date?: string;
  /** Brings the goals into view: a goal's id opens that goal, `true` only the list. */
  goal?: string | true;
}

class PhasesPage {
  at = $state<PhasesPageAt | null>(null);
}

export const phasesPage = new PhasesPage();
export const openPhases = (at: PhasesPageAt = {}) => (phasesPage.at = at);
