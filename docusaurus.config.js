// @ts-check
// `@type` JSDoc annotations allow editor autocompletion and type checking
// (when paired with `@ts-check`).
// See: https://docusaurus.io/docs/api/docusaurus-config

import {themes as prismThemes} from 'prism-react-renderer';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'Backend Fundamentals for Frontend',
  tagline:
    'Una guía para que los frontend dejen de pensar en pantallas y empiecen a pensar en sistemas.',
  favicon: 'img/favicon.ico',

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  // Production url of your site. For a GitHub user page it is https://<user>.github.io
  url: 'https://miguelrbb.github.io',
  // The /<baseUrl>/ pathname under which your site is served.
  // For project pages it MUST be '/<repo-name>/'.
  baseUrl: '/backend-fundamentals-for-frontend/',

  // GitHub pages deployment config.
  organizationName: 'miguelrbb', // GitHub org/user name.
  projectName: 'backend-fundamentals-for-frontend', // Repo name.
  trailingSlash: false,

  onBrokenLinks: 'warn',
  onBrokenMarkdownLinks: 'warn',

  // Preconnect a Google Fonts para que Lexend cargue rápido (mejor que @import en CSS).
  headTags: [
    {
      tagName: 'link',
      attributes: {rel: 'preconnect', href: 'https://fonts.googleapis.com'},
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossorigin: 'anonymous',
      },
    },
  ],
  stylesheets: [
    'https://fonts.googleapis.com/css2?family=Lexend:wght@300..700&display=swap',
  ],

  // Render ```mermaid code blocks as diagrams.
  markdown: {
    mermaid: true,
  },
  themes: ['@docusaurus/theme-mermaid'],

  // html lang metadata.
  i18n: {
    defaultLocale: 'es',
    locales: ['es'],
  },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          // Serve the docs at the site's root.
          routeBasePath: '/',
          sidebarPath: './sidebars.js',
          editUrl:
            'https://github.com/miguelrbb/backend-fundamentals-for-frontend/tree/main/',
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      image: 'img/docusaurus-social-card.jpg',
      colorMode: {
        respectPrefersColorScheme: true,
      },
      // Que los diagramas Mermaid usen Lexend por dentro, no su trebuchet ms por defecto.
      mermaid: {
        options: {
          fontFamily: '"Lexend", system-ui, sans-serif',
        },
      },
      navbar: {
        title: 'Backend Fundamentals',
        logo: {
          alt: 'Backend Fundamentals for Frontend',
          src: 'img/logo.svg',
        },
        items: [
          {
            type: 'docSidebar',
            sidebarId: 'tutorialSidebar',
            position: 'left',
            label: 'Guía',
          },
          {
            href: 'https://github.com/miguelrbb/backend-fundamentals-for-frontend',
            label: 'GitHub',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Guía',
            items: [
              {
                label: 'Introducción',
                to: '/',
              },
            ],
          },
          {
            title: 'Más',
            items: [
              {
                label: 'GitHub',
                href: 'https://github.com/miguelrbb/backend-fundamentals-for-frontend',
              },
            ],
          },
        ],
        copyright: `Copyright © ${new Date().getFullYear()} Miguel Ruiz. Built with Docusaurus.`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
      },
    }),
};

export default config;
