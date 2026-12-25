import { useState, useSyncExternalStore } from 'react';
import { ListChecks } from 'lucide-react';
import {
  preparationProgress,
  type GroupProgress,
  type Preparation,
} from '../../preparation/preparation';
import type { QardServices } from '../../views/services';
import { GroupLevel } from './GroupLevel';

function remaining(progress: GroupProgress): string {
  if (!progress.total) {
    return 'No current cards match this group.';
  }
  return (
    [
      progress.unrated && `${progress.unrated} not rated yet`,
      progress.repeat && `${progress.repeat} to repeat`,
      progress.waiting && `${progress.waiting} back tomorrow`,
    ]
      .filter(Boolean)
      .join(' · ') || 'Every card is at the target'
  );
}
export function PreparationList({
  services,
  now,
  practise,
  resume,
  edit,
}: {
  services: QardServices;
  now: number;
  practise: (preparation: Preparation, groupId: string) => Promise<void>;
  resume: (id: string) => Promise<void>;
  edit: (preparation: Preparation) => void;
}) {
  const saved = useSyncExternalStore(services.reviews.subscribe, services.reviews.getSnapshot);
  const index = useSyncExternalStore(services.index.subscribe, services.index.getSnapshot);
  const [busy, setBusy] = useState(false),
    [deleting, setDeleting] = useState(''),
    [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!saved.preparations.length) {
    return (
      <div className="qard-plans-empty">
        <ListChecks size={32} />
        <h2>No preparations</h2>
        <p>Split your material into groups and repeat each one until you know it well enough.</p>
      </div>
    );
  }
  return (
    <div className="qard-exam-plan-list">
      {error && (
        <p className="qard-error" role="alert">
          {error}
        </p>
      )}
      {saved.preparations.map((preparation) => {
        const progress = preparationProgress(preparation, index.cards, saved.states, now);
        const active = (groupId: string) =>
          saved.sessions.find(
            (item) => item.preparation?.id === preparation.id && item.preparation.group === groupId,
          );
        return (
          <section
            className="qard-exam-plan qard-preparation"
            key={preparation.id}
            aria-label={preparation.name}
          >
            <header>
              <h2>{preparation.name}</h2>
              <p className="qard-muted">
                {progress.reached} of {preparation.groups.length} groups at {preparation.target}%
              </p>
            </header>
            <ol>
              {progress.groups.map((item) => {
                const session = active(item.group.id),
                  current = progress.current === item;
                return (
                  <li key={item.group.id} aria-current={current ? 'step' : undefined}>
                    <GroupLevel progress={item} target={preparation.target} />
                    <div>
                      <span className="qard-muted">{remaining(item)}</span>
                      <button
                        className={current ? 'qard-primary' : undefined}
                        aria-label={`${session ? 'Resume' : 'Practise'} ${item.group.name}`}
                        disabled={busy || index.loading || (!session && !item.queue.length)}
                        onClick={() =>
                          void run(() =>
                            session ? resume(session.id) : practise(preparation, item.group.id),
                          )
                        }
                      >
                        {session ? 'Resume' : 'Practise'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
            {deleting === preparation.id ? (
              <div className="qard-confirm">
                <p>Delete this preparation? Cards, reviews and saved sessions stay saved.</p>
                <div className="qard-actions">
                  <button
                    className="qard-danger"
                    disabled={busy}
                    onClick={() =>
                      void run(() => services.reviews.deletePreparation(preparation.id))
                    }
                  >
                    Delete preparation
                  </button>
                  <button onClick={() => setDeleting('')}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="qard-actions">
                <button disabled={busy} onClick={() => edit(preparation)}>
                  Edit
                </button>
                <button
                  className="qard-danger"
                  disabled={busy}
                  onClick={() => setDeleting(preparation.id)}
                >
                  Delete
                </button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
