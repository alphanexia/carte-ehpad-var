# Carte des EHPAD du Var

Carte de suivi de prospection reliée en direct au Google Sheets « Suivi prospection ».

- Vue par défaut sur le Var, fond Plan IGN (Photo aérienne et OpenStreetMap au choix).
- Vue d'ensemble : le nombre d'EHPAD par commune. En zoomant : une épingle par établissement, avec son nom, colorée selon le **Statut** saisi dans le Sheets.
- Bouton « Me localiser » pour se repérer sur le terrain, avec l'EHPAD le plus proche.
- Actualisation automatique toutes les 60 s, avec un bouton **Actualiser** en plus.
- Repérage des doublons, des adresses imprécises et des adresses hors Var.

## Lien avec le Sheets

La page lit l'onglet publié en CSV (Google Sheets → Fichier → Partager → Publier sur le Web → CSV). Le lien est dans `index.html`, à la ligne `SOURCE:`. Google met à jour la version publiée quelques minutes après chaque modification, et la page la relit toutes les 60 s.

Le dossier `apps-script/` contient une variante qui passe par un script. Elle n'est pas utilisée, parce que Google bloque son autorisation sur ce compte.

## Au quotidien

- L'alternant ajoute une ligne (nom + adresse), et elle apparaît sur la carte quelques minutes plus tard.
- Précision affichée sur la carte : ✅ position exacte · 🟡 rue sans numéro · 🟠 lieu-dit · 🔴 commune seulement · ❌ introuvable.
- Pour corriger une position, ajouter dans le Sheets une colonne **Position manuelle** et y coller « lat, lon » (dans Google Maps, clic droit sur le bâtiment).

Données : adresses géocodées par la Géoplateforme IGN, fonds © IGN, contours des communes issus d'Etalab / IGN Admin Express.
