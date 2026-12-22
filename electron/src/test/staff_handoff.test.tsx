import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { platformBridge } from '../platform/bridge';
import { openStaff } from '../state/staffHandoff';

beforeEach(() => localStorage.clear());
afterEach(() => { vi.restoreAllMocks(); });

it('hands staff off to a separate sign-in with no embedded queues or background polling', async () => {
  const demo = new DemoOpenPakClient();
  const logs = vi.spyOn(demo, 'getStaffLogs');
  const tickets = vi.spyOn(demo, 'listStaffTickets');
  const open = vi.spyOn(platformBridge, 'openExternal').mockResolvedValue(undefined);
  render(<App clientOverride={demo} />);
  const nav = within(await screen.findByRole('complementary', { name: 'Primary navigation' }));
  expect(nav.queryByRole('region', { name: 'Staff' })).toBeNull();
  fireEvent.click(nav.getByRole('button', { name: 'OpenPak Staff' }));
  expect(open).toHaveBeenCalledWith('https://staff.openpak.org/');
  expect(logs).not.toHaveBeenCalled();
  expect(tickets).not.toHaveBeenCalled();
  const card = vi.spyOn(demo, 'getPlayerCard');
  fireEvent.click(within(await screen.findByRole('complementary', { name: 'Members' })).getByText('nora'));
  await screen.findByRole('dialog', { name: 'Player profile for @nora' });
  expect(card).toHaveBeenCalledWith('acc-nora', { staffView: false });
  expect(screen.queryByTestId('staff-account-info')).toBeNull();
  expect(screen.queryByTestId('staff-moderation-box')).toBeNull();
});

it('maps old workspace links to fixed sections without including sensitive parameters', async () => {
  const open = vi.spyOn(platformBridge, 'openExternal').mockResolvedValue(undefined);
  await openStaff('tickets');
  expect(open).toHaveBeenLastCalledWith('https://staff.openpak.org/#inbox');
  await openStaff('logs');
  expect(open).toHaveBeenLastCalledWith('https://staff.openpak.org/#activity');
});
