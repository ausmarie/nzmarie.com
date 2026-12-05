import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SuburbManagementClient from '@/app/admin/suburbs/SuburbManagementClient';

describe('Suburb management page', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('hides paused suburbs by default', () => {
    vi.stubGlobal('fetch', vi.fn());

    render(<SuburbManagementClient />);

    expect(screen.getByRole('checkbox', { name: 'Hide Paused' })).toHaveProperty('checked', true);
  });
});
