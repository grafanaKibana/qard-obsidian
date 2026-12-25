// @vitest-environment jsdom
import { act } from 'preact/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExamPlanner } from '../src/components/ExamPlanner';
import { PreparationRound } from '../src/components/preparation/PreparationRound';
import { CardIndex } from '../src/cards/card-index';
import { ReviewStore } from '../src/review/review-store';
import type { QardServices } from '../src/views/services';

let host: HTMLElement, root: Root, services: QardServices;
const practise = vi.fn(async () => {}),
  resume = vi.fn(async () => {});
beforeEach(() => {
  practise.mockClear();
  resume.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const index = new CardIndex();
  index.setLoading(false);
  index.update('cells.md', '<!-- qard-id: a -->\n> [!qard]- Cells\n> Answer\n');
  index.update('plants.md', '<!-- qard-id: b -->\n> [!qard]- Plants\n> Answer\n');
  services = { index, reviews: new ReviewStore(async () => {}) } as unknown as QardServices;
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
const button = (name: string) =>
  [...host.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === name || b.textContent === name,
  )!;
async function click(name: string) {
  await act(async () => {
    button(name).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
async function field(selector: string, value: string) {
  await act(async () => {
    const input = host.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const include = (deck: string) =>
  act(async () =>
    (host.querySelector(`input[aria-label="Include ${deck}"]`) as HTMLInputElement).click(),
  );
async function create() {
  await act(async () =>
    root.render(
      <ExamPlanner
        services={services}
        start={vi.fn()}
        practise={practise}
        resume={resume}
        back={vi.fn()}
      />,
    ),
  );
  await click('Preparation');
  await click('New preparation');
  await click('Save preparation');
  expect(host.textContent).toContain('Enter a preparation name.');
  await field('input[placeholder="Biology interview"]', 'Interview');
  await field('input[aria-label="Name of group 1"]', 'Cells');
  await click('Save preparation');
  expect(host.textContent).toContain('Choose at least one deck or topic for Cells.');
  await include('cells');
  await click('Add group');
  await field('input[aria-label="Name of group 2"]', 'Plants');
  await include('plants');
  await click('Save preparation');
  return services.reviews.getSnapshot().preparations[0]!;
}

it('creates ordered groups, then practises, resumes, reorders and deletes', async () => {
  const saved = await create();
  expect(saved.groups.map((g) => [g.name, g.selection.decks])).toEqual([
    ['Cells', ['cells']],
    ['Plants', ['plants']],
  ]);
  expect(host.textContent).toContain('0 of 2 groups at 80%');
  expect(host.querySelector('[aria-current="step"]')!.textContent).toContain('Cells');
  await click('Practise Cells');
  expect(practise).toHaveBeenCalledWith(saved, saved.groups[0]!.id);
  await act(async () => {
    await services.reviews.review('a', 3);
  });
  expect(host.textContent).toContain('1 of 2 groups at 80%');
  expect(host.querySelector('[aria-current="step"]')!.textContent).toContain('Plants');
  await act(async () => {
    await services.reviews.startSession(
      services.index.getSnapshot().cards.filter((card) => card.id === 'b'),
      'normal',
      undefined,
      'all',
      { extraNew: true, preparation: { id: saved.id, group: saved.groups[1]!.id } },
    );
  });
  await click('Resume Plants');
  expect(resume).toHaveBeenCalledWith(services.reviews.getSnapshot().sessions[0]!.id);
  await click('Edit');
  await click('Move Plants up');
  await click('Save preparation');
  const edited = services.reviews.getSnapshot().preparations[0]!;
  expect(edited.groups.map((g) => g.name)).toEqual(['Plants', 'Cells']);
  expect(edited.createdAt).toBe(saved.createdAt);
  await click('Delete');
  await click('Delete preparation');
  expect(services.reviews.getSnapshot().preparations).toEqual([]);
  expect(services.reviews.getSnapshot().sessions).toHaveLength(1);
});
it('offers the same group until it reaches the target, then the next one', async () => {
  const saved = await create();
  await services.reviews.review('a', 2);
  await act(async () =>
    root.render(
      <PreparationRound
        services={services}
        session={{ id: saved.id, group: saved.groups[0]!.id }}
        busy={false}
        practise={practise}
      />,
    ),
  );
  expect(host.textContent).toContain('50% · target 80%');
  await click('Practise again');
  expect(practise).toHaveBeenLastCalledWith(saved, saved.groups[0]!.id);
  await act(async () => {
    await services.reviews.review('a', 4);
  });
  expect(host.textContent).toContain('Cells reached its target. Plants is next.');
  await click('Start Plants');
  expect(practise).toHaveBeenLastCalledWith(saved, saved.groups[1]!.id);
});
