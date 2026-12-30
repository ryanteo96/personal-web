/** The nav, in order. The index tabs and the phone tab strip are both built from this list. */
export const pages = [
  { href: '/', label: 'Home', tab: '#CDB98F' },
  { href: '/experience/', label: 'Experience', tab: '#A8B79B' },
  { href: '/life/', label: 'Life', tab: '#A5B6C8' },
  { href: '/contact/', label: 'Contact', tab: '#D3A287' },
  { href: '/blog/', label: 'Notes', tab: '#C9B7C7' },
];

/** Ryan's LinkedIn profile address. While it is empty, no LinkedIn link shows. */
export const linkedin: string = 'https://www.linkedin.com/in/ryanteo96/';

/** Footer and Contact links. */
export const profiles = [
  ...(linkedin ? [{ href: linkedin, label: 'LinkedIn' }] : []),
  { href: 'https://github.com/ryanteo96', label: 'GitHub' },
];

/** The tools line on Experience, and what the structured data says Ryan knows about. */
export const tools = [
  'Vue 3',
  'TypeScript',
  'Nuxt',
  'React',
  'Python',
  'Django',
  'Node.js',
  'Ruby',
  'PostgreSQL',
  'MongoDB',
  'Docker',
  'AWS',
];
