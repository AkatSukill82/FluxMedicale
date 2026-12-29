// Palette « encre et pastels ». Les noms de Tailwind sont conservés pour que tous les écrans
// partagent les mêmes teintes : « blue » est l'encre des boutons, « purple » le lilas, « sky » l'aqua.
// 600 et 700 : le bouton principal et son survol, identiques à `primary`.
const encre = {
  50: '#F5F4F9', 100: '#E9E7F1', 200: '#D3CFE1', 300: '#B2ACC8', 400: '#857DA3', 500: '#5C5479',
  600: '#241F38', 700: '#373052', 800: '#241F38', 900: '#211D30', 950: '#15121F',
};
const aqua = {
  50: '#EFF9FB', 100: '#D6F0F4', 200: '#B3E1E9', 300: '#7FCAD6', 400: '#3FA6B5', 500: '#1A8391',
  600: '#0F6977', 700: '#0D5561', 800: '#0E454E', 900: '#0E3840', 950: '#07232A',
};
const neutre = {
  50: '#F7F6F9', 100: '#F0EEF3', 200: '#E3E0E9', 300: '#CCC8D6', 400: '#8B8699', 500: '#645F73',
  600: '#504B5F', 700: '#3C3849', 800: '#2B2738', 900: '#211D30', 950: '#15121F',
};
const menthe = {
  50: '#EFF9F3', 100: '#D8F1E1', 200: '#B2E2C4', 300: '#7ECB9B', 400: '#45A96E', 500: '#268050',
  600: '#1D6B42', 700: '#195736', 800: '#16462D', 900: '#123924', 950: '#082013',
};
const creme = {
  50: '#FFF9EC', 100: '#FFEFD0', 200: '#FFE0A6', 300: '#FBCB70', 400: '#EDAF3C', 500: '#C08411',
  600: '#885B07', 700: '#6D4908', 800: '#563A0B', 900: '#452F0C', 950: '#271A04',
};
const peche = {
  50: '#FFF5EF', 100: '#FFE7DB', 200: '#FFD2BC', 300: '#FDB291', 400: '#E68257', 500: '#C1542C',
  600: '#A54520', 700: '#853718', 800: '#6A2D16', 900: '#542512', 950: '#301207',
};
const corail = {
  50: '#FFF1F2', 100: '#FFE0E3', 200: '#FFC2C9', 300: '#F8959F', 400: '#E65D6C', 500: '#CD3549',
  600: '#B0213A', 700: '#8E182D', 800: '#731526', 900: '#5C1420', 950: '#34070F',
};
const lilas = {
  50: '#FAF6FF', 100: '#F0E5FE', 200: '#E2CFFB', 300: '#CAACF1', 400: '#A47DD6', 500: '#8055B4',
  600: '#694197', 700: '#55347A', 800: '#432960', 900: '#33204A', 950: '#1F122E',
};

const CLAIR = { encre, aqua, neutre, menthe, creme, peche, corail, lilas };

// Mode sombre. Les fonds clairs deviennent des fonds profonds de la même teinte ; les couleurs
// pleines (500 à 700) ne changent presque pas, car leur texte reste blanc.
const SOMBRE = {
  encre: {
    50: '#232032', 100: '#2C283E', 200: '#3B3553', 300: '#524A72', 400: '#746B9C', 500: '#7A66AE',
    600: '#7F62B8', 700: '#6E529F', 800: '#4A3B78', 900: '#211D30', 950: '#0B0912',
  },
  aqua: {
    50: '#242C3C', 100: '#263546', 200: '#2A4556', 300: '#2E5B6B', 400: '#1A8391', 500: '#1A8391',
    600: '#0F6977', 700: '#0D5561', 800: '#0E454E', 900: '#0E3840', 950: '#07232A',
  },
  neutre: {
    50: '#211E2D', 100: '#282537', 200: '#353147', 300: '#494261', 400: '#6D6585', 500: '#645F73',
    600: '#504B5F', 700: '#3C3849', 800: '#2B2738', 900: '#211D30', 950: '#15121F',
  },
  menthe: {
    50: '#252C35', 100: '#27363A', 200: '#2B4641', 300: '#315D4B', 400: '#268050', 500: '#268050',
    600: '#1D6B42', 700: '#195736', 800: '#16462D', 900: '#123924', 950: '#082013',
  },
  creme: {
    50: '#312A30', 100: '#3C3131', 200: '#503F32', 300: '#6F5534', 400: '#C08411', 500: '#C08411',
    600: '#885B07', 700: '#6D4908', 800: '#563A0B', 900: '#452F0C', 950: '#271A04',
  },
  peche: {
    50: '#352833', 100: '#422F36', 200: '#5A3B3B', 300: '#7A4B41', 400: '#C1542C', 500: '#C1542C',
    600: '#A54520', 700: '#853718', 800: '#6A2D16', 900: '#542512', 950: '#301207',
  },
  corail: {
    50: '#352435', 100: '#422939', 200: '#5A3041', 300: '#7A3A4A', 400: '#CD3549', 500: '#CD3549',
    600: '#B0213A', 700: '#8E182D', 800: '#731526', 900: '#5C1420', 950: '#34070F',
  },
  lilas: {
    50: '#2E2840', 100: '#372E4B', 200: '#473A5F', 300: '#5C497A', 400: '#8055B4', 500: '#8055B4',
    600: '#694197', 700: '#55347A', 800: '#432960', 900: '#33204A', 950: '#1F122E',
  },
};
// Mode sombre, lettres : l'échelle se retourne, une encre foncée devient claire.
const SOMBRE_LETTRES = {
  encre: {
    50: '#F5F4F9', 100: '#E9E7F1', 200: '#D3CFE1', 300: '#6F678F', 400: '#968DB8', 500: '#B0A6D0',
    600: '#CFC6EC', 700: '#DAD3F0', 800: '#E6E1F5', 900: '#F1EEF9', 950: '#FAF9FD',
  },
  aqua: {
    50: '#EFF9FB', 100: '#D6F0F4', 200: '#B3E1E9', 300: '#7FCAD6', 400: '#3FA6B5', 500: '#65BCC9',
    600: '#7FCAD6', 700: '#9ED8E1', 800: '#B3E1E9', 900: '#D6F0F4', 950: '#EFF9FB',
  },
  neutre: {
    50: '#F7F6F9', 100: '#F0EEF3', 200: '#E3E0E9', 300: '#6B6580', 400: '#9790A8', 500: '#ABA5BA',
    600: '#BEB9CA', 700: '#D2CEDC', 800: '#E2DFEA', 900: '#EFEDF4', 950: '#FAF9FC',
  },
  menthe: {
    50: '#EFF9F3', 100: '#D8F1E1', 200: '#B2E2C4', 300: '#7ECB9B', 400: '#45A96E', 500: '#67BD89',
    600: '#7ECB9B', 700: '#9DD9B4', 800: '#B2E2C4', 900: '#D8F1E1', 950: '#EFF9F3',
  },
  creme: {
    50: '#FFF9EC', 100: '#FFEFD0', 200: '#FFE0A6', 300: '#FBCB70', 400: '#EDAF3C', 500: '#F5C05B',
    600: '#FBCB70', 700: '#FDD890', 800: '#FFE0A6', 900: '#FFEFD0', 950: '#FFF9EC',
  },
  peche: {
    50: '#FFF5EF', 100: '#FFE7DB', 200: '#FFD2BC', 300: '#FDB291', 400: '#E68257', 500: '#F49F7A',
    600: '#FDB291', 700: '#FEC5AB', 800: '#FFD2BC', 900: '#FFE7DB', 950: '#FFF5EF',
  },
  corail: {
    50: '#FFF1F2', 100: '#FFE0E3', 200: '#FFC2C9', 300: '#F8959F', 400: '#E65D6C', 500: '#F17F8B',
    600: '#F8959F', 700: '#FCB0B8', 800: '#FFC2C9', 900: '#FFE0E3', 950: '#FFF1F2',
  },
  lilas: {
    50: '#FAF6FF', 100: '#F0E5FE', 200: '#E2CFFB', 300: '#CAACF1', 400: '#A47DD6', 500: '#BB99E6',
    600: '#CAACF1', 700: '#D8C1F7', 800: '#E2CFFB', 900: '#F0E5FE', 950: '#FAF6FF',
  },
};

const NOMS = {
  blue: 'encre', indigo: 'encre', sky: 'aqua', cyan: 'aqua',
  slate: 'neutre', gray: 'neutre', zinc: 'neutre',
  green: 'menthe', emerald: 'menthe', teal: 'aqua',
  amber: 'creme', yellow: 'creme', orange: 'peche',
  red: 'corail', rose: 'corail',
  purple: 'lilas', violet: 'lilas', pink: 'corail',
};
const triplet = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
/** `--encre-600` pour les fonds et les traits, `--l-encre-600` pour les lettres. */
const variables = (prefixe, palettes) => Object.fromEntries(Object.entries(palettes).flatMap(([nom, teintes]) => (
  Object.entries(teintes).map(([teinte, hex]) => [`--${prefixe}${nom}-${teinte}`, triplet(hex)]))));
const couleurs = (prefixe) => Object.fromEntries(Object.entries(NOMS).map(([tailwind, nom]) => [
  tailwind, Object.fromEntries(Object.keys(encre).map((teinte) => [teinte, `rgb(var(--${prefixe}${nom}-${teinte}) / <alpha-value>)`])),
]));

/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: ["class"],
    content: ["./index.html", "./src/**/*.{ts,tsx,js,jsx}"],
  theme: {
  	extend: {
  		fontFamily: {
  			body: ['var(--font-body)'],
  			heading: ['var(--font-heading)'],
  		},
  		boxShadow: {
  			sm: 'none',
  			DEFAULT: 'none',
  			md: '0 2px 8px -2px rgb(33 29 48 / 0.12)',
  			lg: '0 10px 28px -10px rgb(33 29 48 / 0.28)',
  			xl: '0 18px 44px -14px rgb(33 29 48 / 0.34)',
  			'2xl': '0 24px 60px -18px rgb(33 29 48 / 0.4)'
  		},
  		borderRadius: {
  			DEFAULT: '0.5rem',
  			sm: '0.5rem',
  			md: '0.75rem',
  			lg: '1rem',
  			xl: '1.5rem',
  			'2xl': '1.75rem',
  			'3xl': '2rem',
  		},
  		// Base de 13 px sur ordinateur (voir ThemeProvider) : les petites tailles sont relevées pour rester lisibles.
  		fontSize: {
  			xs: ['0.875rem', '1.2rem'],
  			sm: ['0.9375rem', '1.35rem'],
  			base: ['1rem', '1.5rem'],
  			lg: ['1.125rem', '1.55rem'],
  			xl: ['1.3125rem', '1.7rem'],
  			'2xl': ['1.625rem', '2rem'],
  			'3xl': ['2rem', '2.35rem'],
  		},
  		fontWeight: { normal: '400', medium: '500', semibold: '600', bold: '600', extrabold: '650' },
  		colors: {
  			...couleurs(''),
  			// Le rose de l'élément choisi : jamais utilisé pour une alerte.
  			blush: { DEFAULT: 'rgb(var(--blush) / <alpha-value>)', soft: 'rgb(var(--blush-soft) / <alpha-value>)', deep: 'rgb(var(--blush-deep) / <alpha-value>)' },
  			// Toujours blanc, même en mode sombre : QR codes et feuilles à imprimer.
  			papier: '#FFFFFF',
  			// Le menu de l'app, presque noir dans les deux modes.
  			menu: 'hsl(var(--menu))',
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))'
  			},
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			chart: {
  				'1': 'hsl(var(--chart-1))',
  				'2': 'hsl(var(--chart-2))',
  				'3': 'hsl(var(--chart-3))',
  				'4': 'hsl(var(--chart-4))',
  				'5': 'hsl(var(--chart-5))'
  			},
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				accent: 'hsl(var(--sidebar-accent))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))'
  			}
  		},
  		textColor: { ...couleurs('l-'), primary: { DEFAULT: 'hsl(var(--trait))', foreground: 'hsl(var(--primary-foreground))' }, destructive: { DEFAULT: 'hsl(var(--trait-alerte))', foreground: 'hsl(var(--destructive-foreground))' } },
  		backgroundColor: { white: 'hsl(var(--blanc) / <alpha-value>)' },
  		fill: { blush: '#FFC2C9' },
  		stroke: { primary: 'hsl(var(--trait))' },
  		keyframes: {
  			'accordion-down': {
  				from: {
  					height: '0'
  				},
  				to: {
  					height: 'var(--radix-accordion-content-height)'
  				}
  			},
  			'accordion-up': {
  				from: {
  					height: 'var(--radix-accordion-content-height)'
  				},
  				to: {
  					height: '0'
  				}
  			}
  		},
  		animation: {
  			'accordion-down': 'accordion-down 0.2s ease-out',
  			'accordion-up': 'accordion-up 0.2s ease-out'
  		}
  	}
  },
  plugins: [
    require("tailwindcss-animate"),
    // Mêmes limites que src/lib/screens.js.
    ({ addVariant }) => {
      addVariant('pane', '@media (min-width: 768px) and (min-height: 540px)');
      addVariant('flow', ['@media (max-width: 767.98px)', '@media (max-height: 539.98px)']);
      addVariant('short', '@media (max-height: 539.98px)');
    },
    ({ addBase }) => addBase({
      // Une feuille de papier garde les couleurs claires en mode sombre.
      ':root, .papier': { ...variables('', CLAIR), ...variables('l-', CLAIR) },
      '@media not print': { '.dark': { ...variables('', SOMBRE), ...variables('l-', SOMBRE_LETTRES) } },
    }),
  ],
}