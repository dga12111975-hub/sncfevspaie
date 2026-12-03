# Planning EVS

Site web avec comptes (adresse e-mail + mot de passe), rôle administrateur, planning annuel, saisie des jours et estimation de la paie. Aucune dépendance à installer : il faut seulement **Node.js 22.13 ou plus récent**.

## Démarrer

Au premier lancement, indiquez le compte administrateur (il n'est créé que si aucun compte n'existe) :

```bash
ADMIN_EMAIL='dga12111975@gmail.com' ADMIN_PASSWORD='choisissez-un-mot-de-passe-de-10-caracteres-ou-plus' node server.js
```

Puis ouvrez http://localhost:3000. Aux lancements suivants, `node server.js` suffit.
Le mot de passe est transformé (scrypt) avant d'être enregistré : personne ne peut le relire, ni dans la base ni dans l'application.

## Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `PORT` | port d'écoute | 3000 |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | premier administrateur (premier lancement seulement) | |
| `ALLOW_SIGNUP` | `1` pour laisser chacun créer son compte depuis la page de connexion | fermé : seul l'administrateur crée les comptes |
| `COOKIE_SECURE` | `1` si le site est servi en HTTPS | |
| `TRUST_PROXY` | `1` derrière un proxy ou un hébergeur (lit `X-Forwarded-For` et `X-Forwarded-Proto`) | |
| `DB_PATH` | emplacement de la base SQLite | `./data/evs.db` |

## Mettre en ligne

Guide pas à pas pour Windows : voir `GUIDE-MISE-EN-LIGNE.md` (hébergeur Railway, avec le `Dockerfile` fourni). Un hébergeur dont le disque est effacé à chaque redémarrage (par exemple Render gratuit) ne convient pas, car les plannings seraient perdus.

En résumé :

1. Choisissez un hébergeur qui exécute Node.js et garde un **disque persistant** (Render, Railway, Fly.io, un petit serveur VPS…). Le dossier `data/` doit survivre aux redémarrages.
2. Servez le site en **HTTPS** (la plupart des hébergeurs le font seuls), puis définissez `COOKIE_SECURE=1` et, derrière un proxy, `TRUST_PROXY=1`.
3. Commande de démarrage : `node server.js`.

## Comptes

- L'administrateur ajoute, supprime, change le rôle et réinitialise le mot de passe des comptes depuis l'onglet **Comptes**. Il ne voit jamais le mot de passe d'une personne, seulement celui qu'il définit lui-même.
- Chaque personne change son mot de passe depuis ce même onglet.
- Mot de passe de l'administrateur perdu, sans autre administrateur : `NEW_PASSWORD='nouveau-mot-de-passe' node server.js reset-password adresse@exemple.fr`.
- Le planning et la paie de chaque compte sont séparés : l'application n'affiche pas les données d'un compte à un autre, administrateur compris. Les tarifs et le salaire de base par défaut sont communs et modifiables par l'administrateur (onglet **Admin**).

## Limites à connaître

- L'adresse e-mail sert d'identifiant mais n'est **pas vérifiée** et le site **n'envoie pas d'e-mails** : pas de lien de confirmation ni de « mot de passe oublié » automatique. C'est l'administrateur qui réinitialise un mot de passe.
- Après 8 essais de connexion ratés en 15 minutes pour une adresse, les essais suivants sont bloqués un moment.
- Les données sont dans le fichier `data/evs.db` : copiez-le régulièrement pour avoir une sauvegarde. Celui qui contrôle le serveur y a accès.
- Les sessions durent 30 jours.
