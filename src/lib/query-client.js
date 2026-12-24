import { MutationCache, QueryClient } from '@tanstack/react-query';


export const queryClientInstance = new QueryClient({
	// Tout enregistrement peut changer une analyse : elle se relit à la prochaine ouverture.
	mutationCache: new MutationCache({
		onSuccess: () => { queryClientInstance.invalidateQueries({ queryKey: ['analysis'], refetchType: 'none' }); },
	}),
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: 1,
		},
		// Sans réseau, une écriture échoue tout de suite, avec un message. Par défaut elle
		// attendait en silence et partait au retour du réseau, parfois sur un autre patient.
		mutations: { networkMode: 'always' },
	},
});