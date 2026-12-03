# Mettre le site en ligne (Windows, sans ligne de commande)

Durée : environ 20 minutes. Vous avez besoin d'une adresse e-mail et d'un navigateur. Rien à installer sur votre ordinateur.

**Coût** : l'hébergeur utilisé, Railway, propose une offre gratuite (5 $ de crédit d'usage par mois, sans carte bancaire, 0,5 Go de stockage) et une offre Hobby à 5 $ par mois (5 Go). Pour un petit groupe, le crédit gratuit devrait suffire, mais vérifiez les tarifs actuels sur https://railway.com/pricing car ils peuvent changer.

**Pourquoi pas un hébergeur 100 % gratuit comme Render ?** Son offre gratuite efface les données à chaque redémarrage : vous perdriez tous les plannings. Railway garde un disque persistant.

## Étape 1 : préparer les fichiers
1. Faites un clic droit sur `planning-evs-site.zip`, puis **Extraire tout…**.
2. Ouvrez le dossier `planning-evs` obtenu. Vous devez y voir `Dockerfile`, `server.js`, `package.json` et le dossier `public`.

## Étape 2 : créer un espace sur GitHub (le « coffre » du code)
1. Allez sur https://github.com et créez un compte gratuit.
2. Cliquez sur **New** (nouveau dépôt). Nom : `planning-evs`. Choisissez **Private**. Validez avec **Create repository**.
3. Sur la page du dépôt, cliquez sur **uploading an existing file**.
4. Dans l'explorateur Windows, sélectionnez **tout le contenu** du dossier `planning-evs` (Ctrl+A) et glissez-le dans la page GitHub. Le dossier `public` doit apparaître avec ses 3 fichiers.
5. Cliquez sur **Commit changes**.

## Étape 3 : créer le site sur Railway
1. Allez sur https://railway.com et connectez-vous avec **Login with GitHub**.
2. Cliquez sur **New Project**, puis **Deploy from GitHub repo**, et choisissez `planning-evs`. Autorisez l'accès si on vous le demande. Le premier déploiement commence : il peut échouer ou afficher une erreur tant que les réglages ci-dessous ne sont pas faits, c'est normal.

## Étape 4 : ajouter le disque qui garde les données
1. Ouvrez votre service (la carte `planning-evs`).
2. Ajoutez un **Volume** (clic droit sur le projet, ou le bouton **+ Create** puis **Volume**), rattachez-le à ce service, avec le chemin de montage : `/data`

## Étape 5 : régler les variables
Dans le service, ouvrez l'onglet **Variables** et ajoutez ces lignes (nom puis valeur) :

| Nom | Valeur |
|---|---|
| `ADMIN_EMAIL` | `dga12111975@gmail.com` |
| `ADMIN_PASSWORD` | un mot de passe de 10 caractères minimum, **nouveau**, que vous n'utilisez nulle part ailleurs |
| `DB_PATH` | `/data/evs.db` |
| `COOKIE_SECURE` | `1` |
| `TRUST_PROXY` | `1` |

Railway relance le site après chaque changement.

## Étape 6 : obtenir l'adresse du site
1. Dans le service, ouvrez **Settings**, section **Networking**, puis cliquez sur **Generate Domain**.
2. Ouvrez l'adresse obtenue (de la forme `https://….up.railway.app`). L'écran de connexion s'affiche.
3. Connectez-vous avec `ADMIN_EMAIL` et `ADMIN_PASSWORD`.

## Étape 7 : après la première connexion
1. Dans Railway, supprimez la variable `ADMIN_PASSWORD` (elle ne sert qu'au premier démarrage). Si vous la laissez, elle reste visible dans votre compte Railway.
2. Ouvrez l'onglet **Comptes** du site pour ajouter les autres personnes (e-mail + mot de passe provisoire à leur transmettre). Chacune pourra ensuite changer son mot de passe.
3. Envoyez l'adresse du site à ces personnes.

## En cas de problème
- **Page blanche ou erreur** : dans Railway, ouvrez l'onglet **Deployments**, puis **View logs**. Le message « Aucun compte n'existe… » signifie que `ADMIN_EMAIL` ou `ADMIN_PASSWORD` manque ou que le mot de passe fait moins de 10 caractères.
- **Les données disparaissent après un redémarrage** : le volume n'est pas rattaché au service, ou `DB_PATH` n'est pas `/data/evs.db`.
- **Impossible de se connecter alors que le mot de passe est bon** : vérifiez que `COOKIE_SECURE` est à `1` uniquement si l'adresse commence par `https://`.
- **Mot de passe de l'administrateur perdu** : si un autre administrateur existe, il le réinitialise depuis l'onglet Comptes.

Les noms exacts des boutons de Railway peuvent changer avec le temps. Si un écran ne ressemble pas à ce guide, envoyez-moi ce que vous voyez et je vous dis où cliquer.
