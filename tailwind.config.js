// Palette de FluxMed. Les noms de Tailwind sont conservés pour que tous les écrans
// partagent les mêmes teintes : « blue » est le pétrole des blouses de bloc.
const petrole = {
  50: '#EDF6F8', 100: '#D3E9EE', 200: '#A9D3DC', 300: '#76B6C5', 400: '#4295A9', 500: '#1E788E',
  600: '#0D5C6E', 700: '#0B4B5B', 800: '#0A3D4A', 900: '#0A2F3A', 950: '#061E26',
};
const neutre = {
  50: '#F5F8F9', 100: '#EBF0F2', 200: '#DBE4E7', 300: '#C0CDD2', 400: '#768A92', 500: '#566A72',
  600: '#43565E', 700: '#324249', 800: '#212F35', 900: '#132127', 950: '#0A1418',
};
const feuille = {
  50: '#EDF7F0', 100: '#D5ECDC', 200: '#ABD8BA', 300: '#79BD91', 400: '#479C67', 500: '#2D844F',
  600: '#216E40', 700: '#1B5934', 800: '#17472B', 900: '#123822', 950: '#082013',
};
// Jaune du carnet de vaccination.
const carnet = {
  50: '#FFF9E8', 100: '#FEF0C3', 200: '#FCE28C', 300: '#F8CF55', 400: '#F2BC2C', 500: '#D29A10',
  600: '#96690A', 700: '#7A5409', 800: '#61430B', 900: '#4B340B', 950: '#2B1D04',
};
const alerte = {
  50: '#FDF1EF', 100: '#FADDD9', 200: '#F4BBB4', 300: '#EB8F85', 400: '#DD5F53', 500: '#CB4035',
  600: '#B32C22', 700: '#93231B', 800: '#761E18', 900: '#5E1A15', 950: '#350B08',
};
const prune = {
  50: '#F7F4F9', 100: '#ECE5F1', 200: '#D8CBE2', 300: '#BBA5CB', 400: '#977AAE', 500: '#7A5A93',
  600: '#624579', 700: '#503863', 800: '#412E50', 900: '#342540', 950: '#1D1425',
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
  			md: '0 2px 8px -2px rgb(10 47 58 / 0.12)',
  			lg: '0 10px 28px -10px rgb(10 47 58 / 0.28)',
  			xl: '0 18px 44px -14px rgb(10 47 58 / 0.34)',
  			'2xl': '0 24px 60px -18px rgb(10 47 58 / 0.4)'
  		},
  		borderRadius: {
  			'2xl': 'calc(var(--radius) + 6px)',
  			xl: 'calc(var(--radius) + 2px)',
  			lg: 'var(--radius)',
  			md: 'calc(var(--radius) - 2px)',
  			sm: 'calc(var(--radius) - 4px)'
  		},
  		colors: {
  			blue: petrole, indigo: petrole, sky: petrole, cyan: petrole,
  			slate: neutre, gray: neutre, zinc: neutre,
  			green: feuille, emerald: feuille, teal: feuille,
  			amber: carnet, yellow: carnet, orange: carnet,
  			red: alerte, rose: alerte,
  			purple: prune, violet: prune, pink: prune,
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