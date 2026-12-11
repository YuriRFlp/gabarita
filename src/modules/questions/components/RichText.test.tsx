import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RichText } from './RichText';

const BLOCKS = '```\nSELECT 1;\n```\n\n| id | nome |\n|---|---|\n| 1 | Ana |';

describe('RichText', () => {
  it('draws a code block and a table as named, focusable regions — CA-72', () => {
    const { container } = render(<RichText source={BLOCKS} />);

    const code = screen.getByRole('region', { name: 'Bloco de código' });
    expect(code.querySelector('pre > code, code')).toHaveTextContent('SELECT 1;');
    expect(code).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('region', { name: 'Tabela' })).toBeInTheDocument();
    expect(container.querySelectorAll('th[scope="col"]')).toHaveLength(2);
  });

  it('takes no focus and uses no pre inside an option — CA-51', () => {
    const { container } = render(<RichText source={BLOCKS} inOption />);

    expect(container.querySelector('[tabindex]')).toBeNull();
    expect(container.querySelector('pre')).toBeNull();
    expect(screen.getByText('SELECT 1;').tagName).toBe('CODE');
  });

  it('shows everything else as typed, without creating elements — CA-73', () => {
    const source = '# título\n- item **forte**\n    recuado <script>alert(1)</script>';
    const { container } = render(<RichText source={source} />);

    expect(container.textContent).toBe(source);
    expect(container.querySelector('script, strong, h1, ul, em')).toBeNull();
  });
});
