import '@testing-library/jest-dom/vitest';
import { render } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { BrandMasthead } from '@/components/brand/BrandMasthead';
import { FantasyHomePage } from '@/components/fantasyHome/FantasyHomePage';
import { TippingHomePage } from '@/components/tipping/TippingHomePage';

beforeAll(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
});

describe('BrandMasthead illustration override', () => {
  it('defaults to the MCG masthead drawing on cobalt', () => {
    const { container } = render(
      <BrandMasthead ariaLabel="Home">
        <h1>Home</h1>
      </BrandMasthead>
    );

    const images = Array.from(container.querySelectorAll('img'));
    expect(images.length).toBeGreaterThan(0);
    for (const img of images) {
      expect(img).toHaveAttribute('src', '/brand/masthead-mcg.svg');
    }
  });

  it('uses a custom illustrationSrc and illustrationClassName when provided', () => {
    const { container } = render(
      <BrandMasthead
        ariaLabel="Fantasy"
        illustrationSrc="/brand/masthead-fantasy.webp"
        illustrationClassName="opacity-60"
      >
        <h1>Fantasy</h1>
      </BrandMasthead>
    );

    const images = Array.from(container.querySelectorAll('img'));
    expect(images.length).toBeGreaterThan(0);
    for (const img of images) {
      expect(img).toHaveAttribute('src', '/brand/masthead-fantasy.webp');
      expect(img).toHaveClass('opacity-60');
    }
  });

  it('renders FantasyHomePage with the Fantasy chalkboard masthead artwork', () => {
    const { container } = render(<FantasyHomePage />);
    const masthead = container.querySelector('section[aria-labelledby="fantasy-hero-heading"]');
    expect(masthead).not.toBeNull();
    const images = Array.from(masthead!.querySelectorAll('img'));
    expect(images.length).toBeGreaterThan(0);
    for (const img of images) {
      expect(img).toHaveAttribute('src', '/brand/masthead-fantasy.webp');
    }
  });

  it('renders TippingHomePage with the Tipping sheet masthead artwork', () => {
    const { container } = render(<TippingHomePage />);
    const masthead = container.querySelector('section[aria-labelledby="tipping-hero-heading"]');
    expect(masthead).not.toBeNull();
    const images = Array.from(masthead!.querySelectorAll('img'));
    expect(images.length).toBeGreaterThan(0);
    for (const img of images) {
      expect(img).toHaveAttribute('src', '/brand/masthead-tipping.webp');
    }
  });
});
