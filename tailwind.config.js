// Palette « doux et coloré ». Les noms de Tailwind sont conservés pour que tous les écrans
// partagent les mêmes teintes : « blue » est le violet principal.
const violet = {
  50: '#F6F3FD', 100: '#EAE3FB', 200: '#D8CCF6', 300: '#BBA7EC', 400: '#967BDA', 500: '#7658C0',
  600: '#5A3FA0', 700: '#4B3388', 800: '#3C296D', 900: '#2B2140', 950: '#1C142D',
};
const ciel = {
  50: '#F0F6FF', 100: '#DCEBFF', 200: '#BCD8FC', 300: '#90BDF5', 400: '#5D9AE6', 500: '#377AC9',
  600: '#245FA3', 700: '#1E4D84', 800: '#1A3F6B', 900: '#173454', 950: '#0E2036',
};
const neutre = {
  50: '#F8F6FC', 100: '#F0ECF8', 200: '#E2DCEF', 300: '#CBC2DE', 400: '#857A9E', 500: '#62577A',
  600: '#4F4566', 700: '#3D3452', 800: '#2B2140', 900: '#211833', 950: '#140E21',
};
const menthe = {
  50: '#EDF9F1', 100: '#D3F2DD', 200: '#A9E3BC', 300: '#74CC93', 400: '#41AB69', 500: '#25804D',
  600: '#1C6C40', 700: '#185835', 800: '#15472C', 900: '#113923', 950: '#082013',
};
const soleil = {
  50: '#FFF9E2', 100: '#FFEFB0', 200: '#FFE27A', 300: '#FBD04A', 400: '#EFB91F', 500: '#C78F0A',
  600: '#8A5F06', 700: '#6E4B07', 800: '#573C0A', 900: '#45300B', 950: '#271A04',
};
const peche = {
  50: '#FFF4EE', 100: '#FFE6DA', 200: '#FFD0BA', 300: '#FFB08E', 400: '#E98055', 500: '#C4532A',
  600: '#A8451E', 700: '#873717', 800: '#6B2D15', 900: '#552512', 950: '#301207',
};
const corail = {
  50: '#FFF0F1', 100: '#FFDDE0', 200: '#FFBCC2', 300: '#F98D97', 400: '#E85A69', 500: '#CF3347',
  600: '#B3203A', 700: '#8F172D', 800: '#731526', 900: '#5C1420', 950: '#34070F',
};
const mauve = {
  50: '#FBF1F9', 100: '#F7E0F2', 200: '#EDC3E4', 300: '#DE9CD0', 400: '#C46FB3', 500: '#A64C95',
  600: '#8A3A7B', 700: '#702F64', 800: '#59274F', 900: '#45203E', 950: '#281023',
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
  			md: '0 2px 8px -2px rgb(43 33 64 / 0.12)',
  			lg: '0 10px 28px -10px rgb(43 33 64 / 0.28)',
  			xl: '0 18px 44px -14px rgb(43 33 64 / 0.34)',
  			'2xl': '0 24px 60px -18px rgb(43 33 64 / 0.4)'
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
  		// Un cran plus grand que Tailwind : lisible à bout de bras sur une tablette.
  		fontSize: {
  			xs: ['0.8125rem', '1.15rem'],
  			sm: ['0.9375rem', '1.4rem'],
  			base: ['1rem', '1.5rem'],
  			lg: ['1.1875rem', '1.65rem'],
  			xl: ['1.375rem', '1.8rem'],
  			'2xl': ['1.75rem', '2.1rem'],
  			'3xl': ['2.125rem', '2.5rem'],
  		},
  		fontWeight: { normal: '500', medium: '600', semibold: '700', bold: '800' },
  		colors: {
  			blue: violet, indigo: violet, sky: ciel, cyan: ciel,
  			slate: neutre, gray: neutre, zinc: neutre,
  			green: menthe, emerald: menthe, teal: menthe,
  			amber: soleil, yellow: soleil, orange: peche,
  			red: corail, rose: corail,
  			purple: mauve, violet: mauve, pink: mauve,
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