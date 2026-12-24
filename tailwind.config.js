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
  			blue: encre, indigo: encre, sky: aqua, cyan: aqua,
  			slate: neutre, gray: neutre, zinc: neutre,
  			green: menthe, emerald: menthe, teal: aqua,
  			amber: creme, yellow: creme, orange: peche,
  			red: corail, rose: corail,
  			purple: lilas, violet: lilas, pink: corail,
  			// Le rose de l'élément choisi : jamais utilisé pour une alerte.
  			blush: { DEFAULT: '#FFC2C9', soft: '#FFECEE', deep: '#F59BA6' },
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
  plugins: [require("tailwindcss-animate")],
}