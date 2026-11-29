# ninjaromania.ro

Saitul Ligii Române de Ninja Sport: sportivi, competiții, clasamente, istorie. Este un sait static, fără WordPress, construit la fel ca ninjasport.ro.

## Structură
- `data/competitions.json` – toate competițiile (etape de campionat, open, arhivă).
- `data/results/<id>.json` – rezultatele fiecărei competiții: sportiv, categorie, puncte de traseu, timp. Locul și Punctele LRNS se calculează la build.
- `data/athletes.json` – sportivii (id, nume, club, variante de scriere a numelui). **Fără** date de contact și fără date de naștere.
- `data/international.json` – rezultatele echipei României la competiții internaționale.
- `data/seasons.json` – regulile clasamentului: scara de puncte, câte etape contează, coeficientul finalei, categoriile.
- `data/history.json` – cronologia pentru pagina Istorie.
- `content/regulament.html`, `content/liga.html` – textele paginilor.
- `build.mjs` – generează saitul în `dist/` (`node build.mjs`, fără dependențe).

## Reguli de clasament
- **La etapă:** întâi punctele de traseu, apoi timpul.
- **Puncte LRNS pe loc:** 100, 80, 65, 55, 50, 45, 40, 36, 32, 29, 26, 24, 22, 20, 18, 16, 14, 12, 10, 8; de la locul 21 în jos, 5 puncte.
- **Pe sezon:** cele mai bune N−1 etape din N. O etapă marcată `"final": true` în `competitions.json` se înmulțește cu 1,5 și contează mereu.

## Previzualizare și publicare
- **GitHub Pages (test):** activezi o singură dată din Settings → Pages → Source: *GitHub Actions*. Adresa este https://gedai7.github.io/ninjaromania-site/
- **ninjaromania.ro (FTP):** vezi comentariile din `.github/workflows/deploy-ftp.yml`. E dezactivat până la aprobarea saitului.

## Adăugarea unei etape noi
1. Adaugi competiția în `data/competitions.json`.
2. Pui rezultatele în `data/results/<id>.json`, câte un rând pe sportiv: `{"athlete": "<id>", "div": "U9", "sex": "F", "pts": 12, "time": 143.5}`. Timpul se scrie în secunde.
3. Faci push. Clasamentele, profilurile sportivilor și pagina de acasă se actualizează automat.
