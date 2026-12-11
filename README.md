# Carte des EHPAD du Var

Carte de suivi de prospection reliée en direct au Google Sheets « Suivi prospection ».

- Vue par défaut sur le Var, fond Plan IGN (Photo aérienne et OpenStreetMap au choix).
- Communes teintées et chiffrées selon le nombre d'EHPAD.
- Une épingle par établissement, colorée selon le **Statut** saisi dans le Sheets.
- Au zoom rapproché, le **cadastre** s'affiche. En cliquant une épingle, on voit la parcelle (section, numéro, surface).
- Actualisation automatique toutes les 60 s, avec un bouton **Actualiser** en plus.
- Repérage des doublons, des adresses imprécises et des adresses hors Var.

## Mise en route (à faire une fois, sur ordinateur)

1. Dans le Google Sheets : **Extensions → Apps Script**, effacer le contenu, coller [`apps-script/Code.gs`](apps-script/Code.gs), puis **Enregistrer**.
2. Recharger le Sheets. Un menu **🗺️ Carte** apparaît : lancer **Mettre à jour la carte** et accepter les autorisations.
3. Dans Apps Script : **Déployer → Nouveau déploiement → Application Web**, avec *Exécuter en tant que : moi* et *Qui a accès : Tout le monde*. Copier l'URL qui se termine par `/exec`.
4. Coller cette URL dans `index.html`, à la ligne `SOURCE: ''`.

Sans URL, la page affiche un aperçu construit avec les données de l'export PDF.

## Au quotidien

- L'alternant ajoute une ligne (nom + adresse), et elle apparaît sur la carte au chargement suivant.
- Colonne **Géoloc** : ✅ position exacte · 🟡 rue sans numéro · 🟠 lieu-dit · 🔴 commune seulement · ❌ introuvable.
- Pour corriger une position : dans Google Maps, faire un clic droit sur le bâtiment pour copier « lat, lon », puis coller la valeur dans la colonne **Position manuelle**.
- Seules ces colonnes sortent du Sheets : entité, nom, adresse, téléphone, email, statut, retour, date du contact. Les commentaires et les contacts restent privés (réglage `CHAMPS_PUBLICS` dans `Code.gs`).

Données : adresses géocodées par la Géoplateforme IGN, fonds © IGN, contours des communes issus d'Etalab / IGN Admin Express.
