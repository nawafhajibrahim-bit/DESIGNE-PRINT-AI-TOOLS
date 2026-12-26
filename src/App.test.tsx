import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

// Mock react-konva in jsdom (native `canvas` package is not installed; real Konva is tested in browser)
vi.mock('react-konva', () => ({
  Stage: ({ children }: { children?: React.ReactNode }) => <div data-testid="mock-stage">{children}</div>,
  Layer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Group: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: () => null,
  Rect: () => null,
  Image: () => null,
  Transformer: () => null,
}));

import { App } from './App';

describe('AI Print Studio App Smoke & RTL Navigation', () => {
  it('renders RTL Arabic home with all four primary modules and switches views cleanly', async () => {
    render(<App />);
    expect(await screen.findByText(/AI Print Studio — استوديو الطباعة والدعاية/)).toBeInTheDocument();
    expect(screen.getAllByText('توليد الصور').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('تكبير وتحسين الصور')).toBeInTheDocument();
    expect(screen.getByText('إضافة النصوص والتصميم')).toBeInTheDocument();
    expect(screen.getByText('صف وترتيب للطباعة')).toBeInTheDocument();

    // Navigate to Nesting view directly and confirm live calculation appears
    fireEvent.click(screen.getByText('صف وترتيب للطباعة'));
    expect(await screen.findByText(/لا يوجد تداخل أو خروج عن الحدود/)).toBeInTheDocument();

    // Navigate to Projects view
    fireEvent.click(screen.getAllByRole('button', { name: 'مشاريعي' })[0]);
    expect(await screen.findByText('إدارة المشاريع والتخزين المحلي')).toBeInTheDocument();

    // Navigate to Providers view
    fireEvent.click(screen.getByRole('button', { name: 'الإعدادات والمزودون' }));
    expect(await screen.findByText('المزودون والإعدادات ومفاتيح API')).toBeInTheDocument();

    // Navigate to the curated services portal
    fireEvent.click(screen.getAllByRole('button', { name: 'مكتبة الخدمات' })[0]);
    expect(await screen.findByText('بوابة الخدمات والمواقع')).toBeInTheDocument();
    expect(screen.getByText('Cloudflare Workers AI — FLUX Schnell')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /فتح الموقع/ })[0]).toHaveAttribute('href', 'https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/');
    fireEvent.click(screen.getAllByRole('tab', { name: 'Vectors وSVG' })[0]);
    expect(screen.getByText('SVG Repo')).toBeInTheDocument();

    // Navigate to the local background-removal tool
    fireEvent.click(screen.getAllByRole('button', { name: 'تفريغ الخلفية' })[0]);
    expect(await screen.findByText('إزالة خلفية الصورة')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /فتح Cloudinary/ })).toHaveAttribute('href', 'https://cloudinary.com/background-remover');
  });
});
