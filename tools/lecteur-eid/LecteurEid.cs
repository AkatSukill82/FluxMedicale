// FluxMed, lecteur eID : petit programme Windows qui prévient FluxMed dès qu'une carte
// d'identité belge est insérée, pour que le dossier du patient s'ouvre sans rien toucher.
//
// Ce qu'il fait, et rien d'autre :
//  - il surveille les lecteurs de cartes de ce poste ;
//  - il ne lit une carte que si une page FluxMed autorisée la demande ;
//  - il lit l'identité et l'adresse, jamais la photo, et ne demande pas de code PIN ;
//  - il n'enregistre et n'envoie rien : la réponse va au navigateur de ce poste (127.0.0.1).
//
// Compilé avec le compilateur fourni par Windows (.NET Framework 4, C# 5) : voir construire.cmd.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("FluxMed, lecteur eID")]
[assembly: AssemblyProduct("FluxMed")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace FluxMed.LecteurEid
{
    static class Programme
    {
        public const string Version = "1.0";
        public const int Port = 21964;
        const string NomCourt = "FluxMed Lecteur eID";
        const string CleDemarrage = @"Software\Microsoft\Windows\CurrentVersion\Run";

        [STAThread]
        static int Main(string[] args)
        {
            string dossier = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FluxMed");
            bool silencieux = false;
            foreach (string arg in args)
            {
                if (arg == "/silencieux") silencieux = true;
                else if (arg.StartsWith("/donnees:")) dossier = arg.Substring("/donnees:".Length);
            }

            bool premier;
            using (new Mutex(true, "FluxMed.LecteurEid", out premier))
            {
                if (!premier)
                {
                    if (!silencieux) MessageBox.Show("Le lecteur eID de FluxMed est déjà ouvert : regardez près de l'horloge.", NomCourt);
                    return 0;
                }
                Application.EnableVisualStyles();
                Directory.CreateDirectory(dossier);
                Sites sites = new Sites(Path.Combine(dossier, "sites-autorises.txt"));
                Lecteurs lecteurs = new Lecteurs();
                Serveur serveur = new Serveur(lecteurs, sites);
                try
                {
                    serveur.Demarrer();
                }
                catch (SocketException)
                {
                    MessageBox.Show("Un autre programme utilise déjà la porte " + Port + " de ce poste : le lecteur eID ne peut pas démarrer.", NomCourt);
                    return 1;
                }
                lecteurs.Demarrer();

                using (NotifyIcon icone = CreerIcone(sites, dossier))
                {
                    string premiereFois = Path.Combine(dossier, "premiere-fois.txt");
                    if (!silencieux && !File.Exists(premiereFois))
                    {
                        File.WriteAllText(premiereFois, "Question du démarrage avec Windows posée.");
                        DialogResult reponse = MessageBox.Show(
                            "Le lecteur eID est prêt. Vous le retrouverez près de l'horloge.\n\n"
                            + "L'ouvrir tout seul à chaque démarrage de Windows ?",
                            NomCourt, MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                        if (reponse == DialogResult.Yes) ActiverDemarrage(true, dossier);
                    }
                    Application.Run();
                    icone.Visible = false;
                }
                return 0;
            }
        }

        static NotifyIcon CreerIcone(Sites sites, string dossier)
        {
            MenuItem demarrage = new MenuItem("Démarrer avec Windows");
            demarrage.Click += delegate { ActiverDemarrage(!DemarrageActif(), dossier); };
            MenuItem oublier = new MenuItem("Oublier les sites autorisés");
            oublier.Click += delegate
            {
                sites.Vider();
                MessageBox.Show("Aucun site ne peut plus lire les cartes. FluxMed redemandera votre accord.", NomCourt);
            };
            MenuItem quitter = new MenuItem("Quitter");
            quitter.Click += delegate { Application.Exit(); };

            ContextMenu menu = new ContextMenu(new MenuItem[] { demarrage, oublier, new MenuItem("-"), quitter });
            menu.Popup += delegate { demarrage.Checked = DemarrageActif(); };
            return new NotifyIcon { Icon = Dessiner(), Text = NomCourt, ContextMenu = menu, Visible = true };
        }

        static Icon Dessiner()
        {
            using (Bitmap image = new Bitmap(32, 32))
            using (Graphics g = Graphics.FromImage(image))
            using (Brush encre = new SolidBrush(Color.FromArgb(33, 29, 48)))
            using (Brush rose = new SolidBrush(Color.FromArgb(255, 194, 201)))
            {
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                g.FillEllipse(encre, 0, 0, 31, 31);
                g.FillRectangle(rose, 13, 7, 6, 18);
                g.FillRectangle(rose, 7, 13, 18, 6);
                return Icon.FromHandle(image.GetHicon());
            }
        }

        static bool DemarrageActif()
        {
            using (RegistryKey cle = Registry.CurrentUser.OpenSubKey(CleDemarrage))
                return cle != null && cle.GetValue(NomCourt) != null;
        }

        /// <summary>Une copie est gardée dans le dossier de l'utilisateur : le téléchargement peut être effacé.</summary>
        static void ActiverDemarrage(bool actif, string dossier)
        {
            try
            {
                using (RegistryKey cle = Registry.CurrentUser.CreateSubKey(CleDemarrage))
                {
                    if (!actif)
                    {
                        cle.DeleteValue(NomCourt, false);
                        return;
                    }
                    string ici = Application.ExecutablePath;
                    string copie = Path.Combine(dossier, "FluxMed-Lecteur-eID.exe");
                    if (!string.Equals(ici, copie, StringComparison.OrdinalIgnoreCase)) File.Copy(ici, copie, true);
                    cle.SetValue(NomCourt, "\"" + copie + "\" /silencieux");
                }
            }
            catch (Exception erreur)
            {
                MessageBox.Show("Le réglage n'a pas pu être enregistré : " + erreur.Message, NomCourt);
            }
        }
    }

    /// <summary>Sites que la personne devant ce poste a autorisés à recevoir la lecture d'une carte.</summary>
    class Sites
    {
        readonly string fichier;
        readonly HashSet<string> autorises = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        readonly HashSet<string> refuses = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        readonly object question = new object();

        public Sites(string fichier)
        {
            this.fichier = fichier;
            if (!File.Exists(fichier)) return;
            foreach (string ligne in File.ReadAllLines(fichier))
                if (EstAcceptable(ligne.Trim())) autorises.Add(ligne.Trim());
        }

        /// <summary>Une adresse chiffrée, ou une page servie par ce poste même.</summary>
        static bool EstAcceptable(string origine)
        {
            return Regex.IsMatch(origine, @"^https://[a-z0-9.-]+(:\d+)?$", RegexOptions.IgnoreCase)
                || Regex.IsMatch(origine, @"^http://(localhost|127\.0\.0\.1)(:\d+)?$", RegexOptions.IgnoreCase);
        }

        public bool EstAutorise(string origine)
        {
            lock (autorises) return origine != null && autorises.Contains(origine);
        }

        /// <summary>Pose la question une seule fois par site : un refus vaut jusqu'à la fermeture du programme.</summary>
        public bool Demander(string origine)
        {
            if (origine == null || !EstAcceptable(origine)) return false;
            if (EstAutorise(origine)) return true;
            if (!Monitor.TryEnter(question)) return false;
            try
            {
                lock (autorises) if (refuses.Contains(origine)) return false;
                DialogResult reponse = MessageBox.Show(
                    "Le site " + origine + " demande à lire les cartes eID insérées dans ce poste.\n\n"
                    + "Il recevra le nom, les prénoms, le numéro national, la date de naissance, le sexe et l'adresse, sans la photo.\n\n"
                    + "N'acceptez que si c'est bien l'adresse de votre FluxMed.",
                    "Autoriser la lecture des cartes ?", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
                    MessageBoxDefaultButton.Button2, MessageBoxOptions.DefaultDesktopOnly);
                lock (autorises)
                {
                    if (reponse != DialogResult.Yes)
                    {
                        refuses.Add(origine);
                        return false;
                    }
                    autorises.Add(origine);
                    File.WriteAllLines(fichier, new List<string>(autorises).ToArray());
                    return true;
                }
            }
            finally
            {
                Monitor.Exit(question);
            }
        }

        public void Vider()
        {
            lock (autorises)
            {
                autorises.Clear();
                refuses.Clear();
                if (File.Exists(fichier)) File.Delete(fichier);
            }
        }
    }

    /// <summary>Surveille les lecteurs et lit la carte présente.</summary>
    class Lecteurs
    {
        /// <summary>Une carte oubliée dans le lecteur n'ouvre pas un dossier des heures plus tard.</summary>
        static readonly TimeSpan Fraicheur = TimeSpan.FromSeconds(60);

        readonly object etat = new object();
        readonly object lecture = new object();
        readonly Dictionary<string, bool> presentes = new Dictionary<string, bool>();
        string lecteurDeLaCarte;
        long insertion;       // numéro de la dernière insertion
        long servie;          // dernière insertion déjà donnée à une page
        DateTime depuis;

        public bool AUnLecteur { get { lock (etat) return presentes.Count > 0; } }
        public bool AUneCarte { get { lock (etat) return lecteurDeLaCarte != null; } }

        public void Demarrer()
        {
            new Thread(Surveiller) { IsBackground = true, Name = "Lecteurs" }.Start();
        }

        void Surveiller()
        {
            while (true)
            {
                IntPtr contexte = IntPtr.Zero;
                try
                {
                    // Sans lecteur branché, Windows arrête le service des cartes : on réessaie.
                    if (WinSCard.SCardEstablishContext(0, IntPtr.Zero, IntPtr.Zero, out contexte) == 0) SuivreContexte(contexte);
                }
                catch (Exception erreur)
                {
                    Debug.WriteLine(erreur);
                }
                finally
                {
                    if (contexte != IntPtr.Zero) WinSCard.SCardReleaseContext(contexte);
                }
                MettreAJour(new Dictionary<string, bool>());
                Thread.Sleep(2000);
            }
        }

        void SuivreContexte(IntPtr contexte)
        {
            uint[] connus = new uint[0];
            string[] noms = new string[0];
            while (true)
            {
                string[] actuels = WinSCard.Lister(contexte);
                if (actuels == null) return;
                if (string.Join("|", actuels) != string.Join("|", noms))
                {
                    noms = actuels;
                    connus = new uint[noms.Length];
                }
                if (noms.Length == 0)
                {
                    MettreAJour(new Dictionary<string, bool>());
                    Thread.Sleep(1000);
                    continue;
                }

                WinSCard.READERSTATE[] etats = new WinSCard.READERSTATE[noms.Length];
                for (int i = 0; i < noms.Length; i++)
                {
                    etats[i].szReader = noms[i];
                    etats[i].dwCurrentState = connus[i];
                    etats[i].rgbAtr = new byte[36];
                }
                // Rend la main dès qu'une carte entre ou sort ; sinon après une seconde, pour voir un nouveau lecteur.
                int code = WinSCard.SCardGetStatusChange(contexte, 1000, etats, etats.Length);
                if (code == WinSCard.E_TIMEOUT) continue;
                if (code != 0) return;

                Dictionary<string, bool> vues = new Dictionary<string, bool>();
                for (int i = 0; i < noms.Length; i++)
                {
                    connus[i] = etats[i].dwEventState & ~WinSCard.STATE_CHANGED;
                    bool presente = (etats[i].dwEventState & WinSCard.STATE_PRESENT) != 0
                        && (etats[i].dwEventState & WinSCard.STATE_MUTE) == 0;
                    vues[noms[i]] = presente;
                }
                MettreAJour(vues);
            }
        }

        void MettreAJour(Dictionary<string, bool> vues)
        {
            lock (etat)
            {
                foreach (KeyValuePair<string, bool> vue in vues)
                {
                    bool avant;
                    presentes.TryGetValue(vue.Key, out avant);
                    if (!vue.Value || avant) continue;
                    lecteurDeLaCarte = vue.Key;
                    insertion++;
                    depuis = DateTime.UtcNow;
                }
                presentes.Clear();
                foreach (KeyValuePair<string, bool> vue in vues) presentes[vue.Key] = vue.Value;

                bool encoreLa;
                if (lecteurDeLaCarte != null && !(presentes.TryGetValue(lecteurDeLaCarte, out encoreLa) && encoreLa))
                {
                    lecteurDeLaCarte = null;
                    foreach (KeyValuePair<string, bool> vue in presentes) if (vue.Value) lecteurDeLaCarte = vue.Key;
                }
                Monitor.PulseAll(etat);
            }
        }

        /// <summary>
        /// Attend une nouvelle carte. Chaque insertion n'est donnée qu'une fois, à une page encore ouverte.
        /// Renvoie null si rien n'est arrivé dans le délai.
        /// </summary>
        public string AttendreCarte(TimeSpan delai, Func<bool> pageEncoreLa)
        {
            DateTime fin = DateTime.UtcNow + delai;
            string lecteur;
            lock (etat)
            {
                while (true)
                {
                    if (!pageEncoreLa()) return null;
                    if (lecteurDeLaCarte != null && insertion > servie && DateTime.UtcNow - depuis < Fraicheur) break;
                    if (DateTime.UtcNow >= fin) return null;
                    Monitor.Wait(etat, 1000);
                }
                servie = insertion;
                lecteur = lecteurDeLaCarte;
            }
            return Lire(lecteur);
        }

        public string LireMaintenant()
        {
            string lecteur;
            lock (etat)
            {
                lecteur = lecteurDeLaCarte;
                if (lecteur != null) servie = insertion;
            }
            return lecteur == null ? Json.Erreur("SANS_CARTE") : Lire(lecteur);
        }

        /// <summary>Lit la carte et rend le texte JSON à envoyer. Rien n'est gardé.</summary>
        string Lire(string lecteur)
        {
            lock (lecture)
            {
                string raison = "ILLISIBLE";
                // Juste après l'insertion, Windows lit aussi la carte : elle peut être occupée un instant.
                for (int essai = 0; essai < 6; essai++)
                {
                    if (essai > 0) Thread.Sleep(350);
                    try
                    {
                        return CarteBelge.Lire(lecteur);
                    }
                    catch (CarteException erreur)
                    {
                        raison = erreur.Raison;
                        if (!erreur.Reessayer) break;
                    }
                }
                return Json.Erreur(raison);
            }
        }
    }

    class CarteException : Exception
    {
        public readonly string Raison;
        public readonly bool Reessayer;
        public CarteException(string raison, bool reessayer) : base(raison) { Raison = raison; Reessayer = reessayer; }
    }

    /// <summary>Fichiers « identité » et « adresse » d'une carte eID belge, lisibles sans code PIN.</summary>
    static class CarteBelge
    {
        static readonly byte[] Identite = { 0x3F, 0x00, 0xDF, 0x01, 0x40, 0x31 };
        static readonly byte[] Adresse = { 0x3F, 0x00, 0xDF, 0x01, 0x40, 0x33 };

        public static string Lire(string lecteur)
        {
            IntPtr contexte, carte = IntPtr.Zero;
            if (WinSCard.SCardEstablishContext(0, IntPtr.Zero, IntPtr.Zero, out contexte) != 0) throw new CarteException("ILLISIBLE", true);
            try
            {
                uint protocole;
                int code = WinSCard.SCardConnect(contexte, lecteur, WinSCard.SHARE_SHARED, 3, out carte, out protocole);
                if (code == WinSCard.W_REMOVED || code == WinSCard.E_NO_SMARTCARD) throw new CarteException("SANS_CARTE", false);
                if (code != 0) throw new CarteException("ILLISIBLE", true);
                if (WinSCard.SCardBeginTransaction(carte) != 0) throw new CarteException("ILLISIBLE", true);
                try
                {
                    Dictionary<int, string> identite = Champs(LireFichier(carte, protocole, Identite, true));
                    Dictionary<int, string> adresse;
                    try { adresse = Champs(LireFichier(carte, protocole, Adresse, false)); }
                    catch (CarteException) { adresse = new Dictionary<int, string>(); }
                    return Json.Carte(identite, adresse);
                }
                finally
                {
                    WinSCard.SCardEndTransaction(carte, 0);
                }
            }
            finally
            {
                if (carte != IntPtr.Zero) WinSCard.SCardDisconnect(carte, 0); // 0 : la carte reste alimentée, d'autres programmes s'en servent
                WinSCard.SCardReleaseContext(contexte);
            }
        }

        static byte[] LireFichier(IntPtr carte, uint protocole, byte[] chemin, bool obligatoire)
        {
            byte[] selection = new byte[5 + chemin.Length];
            selection[1] = 0xA4; selection[2] = 0x08; selection[3] = 0x0C; selection[4] = (byte)chemin.Length;
            chemin.CopyTo(selection, 5);
            byte[] reponse = Envoyer(carte, protocole, selection);
            int statut = Statut(reponse);
            // Le fichier n'existe pas : carte bancaire, ISI+, carte professionnelle…
            if (statut != 0x9000 && statut >> 8 != 0x61) throw new CarteException(obligatoire ? "AUTRE_CARTE" : "SANS_ADRESSE", false);

            using (MemoryStream contenu = new MemoryStream())
            {
                while (contenu.Length < 4096)
                {
                    int position = (int)contenu.Length;
                    byte longueur = 0xF8;
                    reponse = Envoyer(carte, protocole, Bloc(position, longueur));
                    statut = Statut(reponse);
                    if (statut >> 8 == 0x6C) // la carte annonce la longueur exacte qui reste
                    {
                        longueur = (byte)(statut & 0xFF);
                        reponse = Envoyer(carte, protocole, Bloc(position, longueur));
                        statut = Statut(reponse);
                    }
                    if (statut == 0x6B00) break; // au-delà de la fin
                    if (statut != 0x9000 && statut != 0x6282) throw new CarteException("ILLISIBLE", true);
                    contenu.Write(reponse, 0, reponse.Length - 2);
                    if (reponse.Length - 2 < 0xF8) break;
                }
                return contenu.ToArray();
            }
        }

        static byte[] Bloc(int position, byte longueur)
        {
            return new byte[] { 0x00, 0xB0, (byte)(position >> 8), (byte)position, longueur };
        }

        static int Statut(byte[] reponse)
        {
            return reponse[reponse.Length - 2] << 8 | reponse[reponse.Length - 1];
        }

        static byte[] Envoyer(IntPtr carte, uint protocole, byte[] commande)
        {
            WinSCard.IO_REQUEST envoi = new WinSCard.IO_REQUEST { dwProtocol = protocole, cbPciLength = 8 };
            byte[] tampon = new byte[258];
            int longueur = tampon.Length;
            int code = WinSCard.SCardTransmit(carte, ref envoi, commande, commande.Length, IntPtr.Zero, tampon, ref longueur);
            if (code == WinSCard.W_REMOVED) throw new CarteException("SANS_CARTE", false);
            if (code != 0 || longueur < 2) throw new CarteException("ILLISIBLE", true);
            byte[] reponse = new byte[longueur];
            Array.Copy(tampon, reponse, longueur);
            return reponse;
        }

        /// <summary>Suite de champs : un numéro, une longueur, puis le texte.</summary>
        static Dictionary<int, string> Champs(byte[] contenu)
        {
            Dictionary<int, string> champs = new Dictionary<int, string>();
            int i = 0;
            while (i + 1 < contenu.Length)
            {
                int numero = contenu[i++];
                int longueur = 0;
                byte partie;
                do
                {
                    partie = contenu[i++];
                    longueur += partie;
                } while (partie == 0xFF && i < contenu.Length);
                if (numero == 0 && longueur == 0) break; // remplissage de fin de fichier
                if (i + longueur > contenu.Length) break;
                if (!champs.ContainsKey(numero)) champs[numero] = Encoding.UTF8.GetString(contenu, i, longueur).Trim();
                i += longueur;
            }
            return champs;
        }
    }

    static class Json
    {
        static readonly string[][] Mois =
        {
            new[] { "JAN" }, new[] { "FEV", "FEB", "FÉV" }, new[] { "MAR", "MÄR", "MRT", "MAA" }, new[] { "AVR", "APR" },
            new[] { "MAI", "MEI" }, new[] { "JUIN", "JUN" }, new[] { "JUIL", "JUL" }, new[] { "AOU", "AUG", "AOÛ" },
            new[] { "SEP" }, new[] { "OCT", "OKT" }, new[] { "NOV" }, new[] { "DEC", "DEZ", "DÉC" }
        };

        public static string Erreur(string raison)
        {
            return "{\"etat\":\"erreur\",\"raison\":" + Texte(raison) + "}";
        }

        /// <summary>Même forme que la lecture d'un fichier .eid par FluxMed (eidFile.js).</summary>
        public static string Carte(Dictionary<int, string> identite, Dictionary<int, string> adresse)
        {
            string sexe = Champ(identite, 13).ToUpperInvariant();
            string genre = sexe == "M" ? "male" : sexe == "F" || sexe == "V" || sexe == "W" ? "female" : null;
            string lieu = "null";
            if (Champ(adresse, 1) != "" || Champ(adresse, 3) != "")
            {
                lieu = "{\"line\":[" + Texte(Champ(adresse, 1)) + "],\"postalCode\":" + Texte(Champ(adresse, 2))
                    + ",\"city\":" + Texte(Champ(adresse, 3)) + ",\"country\":\"BE\"}";
            }
            return "{\"etat\":\"lue\",\"carte\":{\"nationalNumber\":" + Texte(Champ(identite, 6))
                + ",\"lastName\":" + Texte(Champ(identite, 7))
                + ",\"firstName\":" + Texte(Champ(identite, 8))
                + ",\"birthDate\":" + Texte(DateIso(Champ(identite, 12)))
                + ",\"gender\":" + Texte(genre)
                + ",\"address\":" + lieu + "}}";
        }

        static string Champ(Dictionary<int, string> champs, int numero)
        {
            string valeur;
            return champs.TryGetValue(numero, out valeur) ? valeur : "";
        }

        /// <summary>« 05 AVR  1980 » ou « 05.APR.1980 » : le mois dépend de la langue de la commune.</summary>
        static string DateIso(string texte)
        {
            Match date = Regex.Match(texte.ToUpperInvariant(), @"^(\d{1,2})[\s.]+(\p{L}+)[\s.]+(\d{4})$");
            if (!date.Success) return null;
            for (int mois = 0; mois < 12; mois++)
                foreach (string debut in Mois[mois])
                    if (date.Groups[2].Value.StartsWith(debut, StringComparison.Ordinal))
                        return string.Format(CultureInfo.InvariantCulture, "{0}-{1:00}-{2:00}",
                            date.Groups[3].Value, mois + 1, int.Parse(date.Groups[1].Value, CultureInfo.InvariantCulture));
            return null;
        }

        public static string Texte(string valeur)
        {
            if (valeur == null) return "null";
            StringBuilder sortie = new StringBuilder("\"");
            foreach (char c in valeur)
            {
                if (c == '"' || c == '\\') sortie.Append('\\').Append(c);
                else if (c < ' ' || c == '<' || c == '\u2028' || c == '\u2029') sortie.AppendFormat("\\u{0:x4}", (int)c);
                else sortie.Append(c);
            }
            return sortie.Append('"').ToString();
        }
    }

    /// <summary>Répond aux pages FluxMed ouvertes sur ce poste, et à elles seules.</summary>
    class Serveur
    {
        const int ConnexionsMax = 24;
        static readonly TimeSpan Attente = TimeSpan.FromSeconds(25);

        readonly Lecteurs lecteurs;
        readonly Sites sites;
        readonly TcpListener ecoute = new TcpListener(IPAddress.Loopback, Programme.Port);
        int connexions;

        public Serveur(Lecteurs lecteurs, Sites sites)
        {
            this.lecteurs = lecteurs;
            this.sites = sites;
        }

        public void Demarrer()
        {
            ecoute.ExclusiveAddressUse = true;
            ecoute.Start();
            new Thread(Accueillir) { IsBackground = true, Name = "Serveur" }.Start();
        }

        void Accueillir()
        {
            while (true)
            {
                TcpClient client = ecoute.AcceptTcpClient();
                if (Interlocked.Increment(ref connexions) > ConnexionsMax)
                {
                    Interlocked.Decrement(ref connexions);
                    client.Close();
                    continue;
                }
                new Thread(delegate ()
                {
                    try { using (client) Repondre(client); }
                    catch (IOException) { }
                    catch (SocketException) { }
                    catch (ObjectDisposedException) { }
                    finally { Interlocked.Decrement(ref connexions); }
                }) { IsBackground = true }.Start();
            }
        }

        void Repondre(TcpClient client)
        {
            client.ReceiveTimeout = 5000;
            client.SendTimeout = 5000;
            NetworkStream flux = client.GetStream();
            string demande = LireEntete(flux);
            if (demande == null) return;

            string[] lignes = demande.Split(new[] { "\r\n" }, StringSplitOptions.None);
            string[] premiere = lignes[0].Split(' ');
            if (premiere.Length != 3) return;
            Dictionary<string, string> entetes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 1; i < lignes.Length; i++)
            {
                int deux = lignes[i].IndexOf(':');
                if (deux > 0) entetes[lignes[i].Substring(0, deux).Trim()] = lignes[i].Substring(deux + 1).Trim();
            }

            // Un site qui fait pointer son propre nom vers ce poste garderait son nom ici : on refuse.
            string hote;
            entetes.TryGetValue("Host", out hote);
            if (hote != "127.0.0.1:" + Programme.Port) { Envoyer(flux, "421 Misdirected Request", null, "{}"); return; }

            string origine;
            entetes.TryGetValue("Origin", out origine);
            string methode = premiere[0];
            string chemin = premiere[1].Split('?')[0];

            if (methode == "OPTIONS") { Envoyer(flux, "204 No Content", origine, ""); return; }
            if (methode == "GET" && chemin == "/etat")
            {
                bool connu = sites.EstAutorise(origine);
                Envoyer(flux, "200 OK", origine, "{\"version\":\"" + Programme.Version + "\",\"autorise\":" + Oui(connu)
                    + (connu ? ",\"lecteur\":" + Oui(lecteurs.AUnLecteur) + ",\"carte\":" + Oui(lecteurs.AUneCarte) : "") + "}");
                return;
            }
            if (methode == "POST" && chemin == "/autoriser")
            {
                Envoyer(flux, "200 OK", origine, "{\"autorise\":" + Oui(sites.Demander(origine)) + "}");
                return;
            }
            // Rien de ce qui suit n'est servi sans l'accord donné sur ce poste.
            if (!sites.EstAutorise(origine)) { Envoyer(flux, "403 Forbidden", origine, "{\"etat\":\"refuse\"}"); return; }

            if (methode == "GET" && chemin == "/carte")
            {
                Socket prise = client.Client;
                string carte = lecteurs.AttendreCarte(Attente, delegate { return !(prise.Poll(0, SelectMode.SelectRead) && prise.Available == 0); });
                Envoyer(flux, "200 OK", origine, carte ?? "{\"etat\":\"rien\"}");
                return;
            }
            if (methode == "POST" && chemin == "/lire") { Envoyer(flux, "200 OK", origine, lecteurs.LireMaintenant()); return; }
            Envoyer(flux, "404 Not Found", origine, "{}");
        }

        static string Oui(bool valeur) { return valeur ? "true" : "false"; }

        static string LireEntete(NetworkStream flux)
        {
            byte[] tampon = new byte[8192];
            int recus = 0;
            while (recus < tampon.Length)
            {
                int lus = flux.Read(tampon, recus, tampon.Length - recus);
                if (lus == 0) return null;
                recus += lus;
                string texte = Encoding.ASCII.GetString(tampon, 0, recus);
                int fin = texte.IndexOf("\r\n\r\n", StringComparison.Ordinal);
                if (fin >= 0) return texte.Substring(0, fin);
            }
            return null;
        }

        static void Envoyer(NetworkStream flux, string statut, string origine, string corps)
        {
            byte[] contenu = Encoding.UTF8.GetBytes(corps);
            StringBuilder entete = new StringBuilder("HTTP/1.1 " + statut + "\r\n");
            entete.Append("Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nVary: Origin\r\n");
            if (origine != null && origine.IndexOfAny(new[] { '\r', '\n' }) < 0)
            {
                entete.Append("Access-Control-Allow-Origin: " + origine + "\r\nAccess-Control-Allow-Methods: GET, POST\r\n");
                entete.Append("Access-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n");
            }
            entete.Append("Content-Length: " + contenu.Length + "\r\nConnection: close\r\n\r\n");
            byte[] tete = Encoding.ASCII.GetBytes(entete.ToString());
            flux.Write(tete, 0, tete.Length);
            flux.Write(contenu, 0, contenu.Length);
            flux.Flush();
        }
    }

    static class WinSCard
    {
        public const int E_TIMEOUT = unchecked((int)0x8010000A);
        public const int E_NO_READERS = unchecked((int)0x8010002E);
        public const int E_NO_SMARTCARD = unchecked((int)0x8010000C);
        public const int W_REMOVED = unchecked((int)0x80100069);
        public const uint SHARE_SHARED = 2;
        public const uint STATE_CHANGED = 0x2;
        public const uint STATE_PRESENT = 0x20;
        public const uint STATE_MUTE = 0x200;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct READERSTATE
        {
            public string szReader;
            public IntPtr pvUserData;
            public uint dwCurrentState;
            public uint dwEventState;
            public uint cbAtr;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 36)] public byte[] rgbAtr;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct IO_REQUEST { public uint dwProtocol; public uint cbPciLength; }

        [DllImport("winscard.dll")] public static extern int SCardEstablishContext(uint portee, IntPtr r1, IntPtr r2, out IntPtr contexte);
        [DllImport("winscard.dll")] public static extern int SCardReleaseContext(IntPtr contexte);
        [DllImport("winscard.dll", EntryPoint = "SCardListReadersW", CharSet = CharSet.Unicode)]
        static extern int SCardListReaders(IntPtr contexte, string groupes, [Out] char[] lecteurs, ref int longueur);
        [DllImport("winscard.dll", EntryPoint = "SCardGetStatusChangeW", CharSet = CharSet.Unicode)]
        public static extern int SCardGetStatusChange(IntPtr contexte, uint delai, [In, Out] READERSTATE[] etats, int nombre);
        [DllImport("winscard.dll", EntryPoint = "SCardConnectW", CharSet = CharSet.Unicode)]
        public static extern int SCardConnect(IntPtr contexte, string lecteur, uint partage, uint protocoles, out IntPtr carte, out uint protocole);
        [DllImport("winscard.dll")] public static extern int SCardDisconnect(IntPtr carte, uint suite);
        [DllImport("winscard.dll")] public static extern int SCardBeginTransaction(IntPtr carte);
        [DllImport("winscard.dll")] public static extern int SCardEndTransaction(IntPtr carte, uint suite);
        [DllImport("winscard.dll")]
        public static extern int SCardTransmit(IntPtr carte, ref IO_REQUEST envoi, byte[] commande, int longueurCommande,
            IntPtr reception, [Out] byte[] reponse, ref int longueurReponse);

        /// <summary>Noms des lecteurs branchés, ou null si le service des cartes ne répond plus.</summary>
        public static string[] Lister(IntPtr contexte)
        {
            int longueur = 0;
            int code = SCardListReaders(contexte, null, null, ref longueur);
            if (code == E_NO_READERS) return new string[0];
            if (code != 0) return null;
            char[] noms = new char[longueur];
            if (SCardListReaders(contexte, null, noms, ref longueur) != 0) return null;
            return new string(noms).Split(new[] { '\0' }, StringSplitOptions.RemoveEmptyEntries);
        }
    }
}
