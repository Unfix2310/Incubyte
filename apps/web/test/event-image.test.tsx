import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EventImage } from '../src/components/EventImage.js';

describe('EventImage', () => {
  it('EventImage: renders remote imageUrl lazily with no-referrer and fixed aspect box', () => {
    const { container } = render(
      <EventImage
        src="https://images.example.com/show.jpg"
        category="concert"
        alt="Indie Dusk Concert"
      />,
    );

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('aspect-video');

    const img = screen.getByRole('img', { name: 'Indie Dusk Concert' });
    expect(img).toHaveAttribute('src', 'https://images.example.com/show.jpg');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('decoding', 'async');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
  });

  it('EventImage: falls back to category webp when src is null or errors', () => {
    const { rerender } = render(<EventImage src={null} category="comedy" alt="Comedy Special" />);
    expect(screen.getByRole('img', { name: 'Comedy Special' })).toHaveAttribute(
      'src',
      '/images/fallback/comedy.webp',
    );

    rerender(
      <EventImage src="https://broken.example.com/404.jpg" category="workshop" alt="Pottery" />,
    );
    const img = screen.getByRole('img', { name: 'Pottery' });
    expect(img).toHaveAttribute('src', 'https://broken.example.com/404.jpg');

    fireEvent.error(img);
    expect(img).toHaveAttribute('src', '/images/fallback/workshop.webp');
  });
});
