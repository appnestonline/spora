# Spora – postavljanje na VPS

Cilj: `https://spora.appnest.online` na mobitelu, s prijavom, samo za tebe.

```
mobitel ──HTTPS──► Caddy ─► Spora (Node, 127.0.0.1:3010)        ← Contabo VPS 178.238.233.181
                                 │
                                 ▼
                 ~/apps/spora/data/spora.db  +  data/photos/
                 ~/apps/spora/backups/       (svake noći u 03:30, zadnjih 30)
```

| Što | Vrijednost |
|---|---|
| Port aplikacije | `3010` (3000–3009 su zauzeti: febra, tensio, doza, slovko, toolbin, mena, početna, divido, index, klima; provjera: `sudo ss -ltnp \| grep 127.0.0.1:30`) |
| Poddomena | `spora.appnest.online` (wildcard DNS već pokazuje na VPS) |
| Node | **22.13 ili noviji** (Spora koristi ugrađeni `node:sqlite`). Provjera: `node --version` |

> **Već si klonirao prvu verziju na VPS?** Napravi korake 1 (novi commit) i onda samo
> [Nadogradnja s v1 na v2](#nadogradnja-s-v1-na-v2) na dnu. Inače kreni redom od 0.

---

## 0. Node na VPS-u

```bash
node --version
```
Ako je ispod `v22.13`, nadogradi Node isto kako je instaliran za ostale aplikacije (NodeSource ili `n`),
pa provjeri da Febra, Tensio, Doza i Klima i dalje rade (`node test.js` u svakoj mapi). Sve su bez ovisnosti,
pa nadogradnja na novi LTS ne bi smjela ništa slomiti.

---

## 1. Kod na GitHub (s Windowsa)

Napravi **privatni** repozitorij `appnestonline/spora` na GitHubu, prazan, bez README-a. Zatim u PowerShellu:

```powershell
cd C:\Users\ikordic\Desktop\side_projects\spora
git add -A
git commit -m "Spora v2: polica, sojevi, zalihe, lokacije, analitika"
git push
```

(Prvi put, dok repozitorij još nije povezan: `git branch -M main`, `git remote add origin git@github.com:appnestonline/spora.git`, `git push -u origin main`.)

`data/`, `data-dev/`, `data-v1/`, `backups/` i `spora.env` su u `.gitignore`, pa na GitHub ne ide ništa osobno ni tajno.

---

## 2. VPS: aplikacija

### 2a. Kloniranje

Kao za Klimu. Ako deploy korisnik koristi **deploy key**, GitHub ne dopušta isti ključ na dva repozitorija,
pa Spora dobiva svoj. Tri koraka, **ne lijepi ih zajedno** (drugi se radi u pregledniku):

**1) Ključ i SSH alias** (kao `deploy`):

```bash
sudo -iu deploy
ssh-keygen -t ed25519 -f ~/.ssh/spora_deploy -N "" -C "deploy@appnest spora"
cat >> ~/.ssh/config <<'EOF'
Host github-spora
  HostName github.com
  User git
  IdentityFile ~/.ssh/spora_deploy
  IdentitiesOnly yes
EOF
cat ~/.ssh/spora_deploy.pub
```

**2) Na GitHubu:** <https://github.com/appnestonline/spora/settings/keys> → **Add deploy key** → zalijepi cijeli
redak koji je ispisao zadnji `cat` (`ssh-ed25519 AAAA… deploy@appnest spora`), naslov npr. `vps`,
**Allow write access** ostavi isključeno → Add key.

**3) Provjera pa kloniranje:**

```bash
ssh -T github-spora
# očekivano: Hi appnestonline/spora! You've successfully authenticated, but GitHub does not provide shell access.
git clone github-spora:appnestonline/spora.git ~/apps/spora
```

Ako `ssh -T` javi `Permission denied (publickey)`:

| Provjera | Što znači |
|---|---|
| `ls -l ~/.ssh/spora_deploy*` javlja *No such file* | ključ je napravljen pod drugim korisnikom (prije `sudo -iu deploy`) → ponovi korak 1 kao `deploy` |
| `ssh -vT github-spora 2>&1 \| grep -i unprotected` nešto ispiše | preširoka prava → `chmod 600 ~/.ssh/spora_deploy` |
| `ssh-keygen -lf ~/.ssh/spora_deploy.pub` ne odgovara otisku (SHA256:…) na GitHub stranici iz koraka 2 | na GitHubu je drugi ključ ili nijedan → ponovi korak 2 |

### 2b. Testovi, lozinka, početno stanje (još uvijek kao `deploy`)

```bash
cd ~/apps/spora
mkdir -m 700 data backups
node test.js                    # mora završiti s "0 failed" (vrti se na privremenoj bazi, ne dira data/)
node admin.js passwd --ask      # upiši svoju lozinku (min. 10 znakova)
node admin.js seed              # ono što imaš prema handoffu: sojevi, lokacije, zalihe, recepti, stavke (samo u praznu bazu)
node admin.js status
exit
```

`spora.env` nije potreban. Tipovi stavki, arak naljepnica, adresa u QR kodu i veličina fotografija
mijenjaju se u aplikaciji pod *Postavke*.

### 2c. systemd servis i noćna kopija

```bash
sudo cp /home/deploy/apps/spora/deploy/spora.service /etc/systemd/system/
sudo cp /home/deploy/apps/spora/deploy/spora-backup.service /home/deploy/apps/spora/deploy/spora-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now spora
sudo systemctl enable --now spora-backup.timer
sudo systemctl status spora              # active (running)
journalctl -u spora -n 20                # "Spora running on http://127.0.0.1:3010"
sudo systemctl start spora-backup        # odmah jedna kopija, za provjeru
ls -l /home/deploy/apps/spora/backups
systemctl list-timers spora-backup.timer
```

### 2d. Caddy

Dodaj blok iz `deploy/Caddyfile` na kraj `/etc/caddy/Caddyfile`:

```bash
sudo nano /etc/caddy/Caddyfile
sudo -u caddy caddy validate --config /etc/caddy/Caddyfile   # kao caddy, NE kao root (vidi 5.)
sudo systemctl reload caddy
```

**Sporu ne dodaji** u `.more-tools` poveznice ostalih aplikacija. Ona je privatna.

---

## 3. Mobitel

1. Otvori `https://spora.appnest.online` i prijavi se. Neka upravitelj lozinki zapamti lozinku.
2. **Android (Brave/Chrome):** izbornik ⋮ → *Dodaj na početni zaslon*. **iPhone (Safari):** Dijeli → *Dodaj na početni zaslon*.
3. Prijava vrijedi dok aplikaciju otvoriš barem jednom u pola godine (najdulje 400 dana, onda se ponovno prijaviš).
4. Naljepnice: *Postavke → Postavke arka*. Odaberi svoj arak ili upiši mjere, ispiši **probni arak** na
   običan papir, stavi ga preko araka naljepnica prema svjetlu i ispravi pomak (gore/lijevo) ako treba.
   U dijalogu ispisa uvijek: margine *Ništa*, mjerilo *100 %*, bez zaglavlja i podnožja.
5. Skeniranje: kamera mobitela otvara QR s naljepnice ravno na stranicu stavke (ili lokacije). Na Androidu
   ekran *Skeniraj* čita QR i u aplikaciji (Chrome), na iPhoneu koristi kameru ili upiši kod.

---

## 4. Svakodnevno održavanje

| Što | Kako (na VPS-u) |
|---|---|
| Ažuriranje | `sudo -iu deploy` → `cd ~/apps/spora && git pull && node test.js` → `exit` → `sudo systemctl restart spora` |
| Kopija odmah | `sudo systemctl start spora-backup` ili u aplikaciji *Postavke → Izvoz i sigurnosna kopija* |
| Kopiju na laptop | s Windowsa: `scp deploy@178.238.233.181:apps/spora/backups/spora-backup-*.zip .` |
| Vraćanje kopije | `sudo systemctl stop spora` → `sudo -u deploy bash -c 'cd ~/apps/spora && node admin.js restore backups/spora-backup-....zip --force'` → `sudo systemctl start spora` (stara mapa ostaje kao `data.before-restore-…`) |
| Izgubljen mobitel | `sudo -u deploy bash -c 'cd ~/apps/spora && node admin.js logout'` (odjavi sve uređaje), po potrebi i `passwd --ask` |
| Upit u bazu | `sudo -u deploy bash -c 'cd ~/apps/spora && node admin.js sql "SELECT code, status FROM item"'` (samo čitanje) |
| Zapisi servisa | `journalctl -u spora -f` |

Promjene samo u `public/` (izgled) ne traže restart. Aplikacija se uvijek prvo traži s mreže, pa mobitel
novu verziju dobije čim ima signala; spremljena kopija služi samo kad mreže nema.

---

## 5. Ako ne radi

| Simptom | Provjeri |
|---|---|
| Servis se ne diže, u zapisu *Spora needs Node.js 22.13 or newer* | Node je prestar, vidi 0. |
| Servis se ne diže, u zapisu *This data folder holds Spora v1 data* | Vidi [Nadogradnja s v1 na v2](#nadogradnja-s-v1-na-v2). |
| Servis se ne diže, `status=226/NAMESPACE` | Mapa `data/` ne postoji (npr. nakon novog `git clone`; nije u gitu). Kao `deploy`: `cd ~/apps/spora && mkdir -m 700 -p data backups`, pa 2b (lozinka, seed) i `sudo systemctl restart spora`. |
| Servis se ne diže (EACCES/EROFS) | `sudo chown -R deploy:deploy /home/deploy/apps/spora/data /home/deploy/apps/spora/backups`; `ReadWritePaths` mora pokazivati na `data` (i `backups` za kopiju). |
| `systemctl reload caddy` ne uspije, a `validate` kaže *Valid* | Ako piše *permission denied* za `/var/log/caddy/spora.log`: `sudo chown caddy:caddy /var/log/caddy/spora.log`, pa ponovi reload. |
| Stranica: 502 Bad Gateway | `systemctl status spora`, `journalctl -u spora -n 50` |
| Prijava se ne pamti | Spora iza Caddyja koristi `__Host-` kolačić koji traži HTTPS; `TRUST_PROXY=1` mora biti u unitu. |
| „Previše pokušaja prijave" | 10 pokušaja u 15 minuta s iste adrese. Pričekaj ili restartaj servis. |
| Naljepnice pomaknute | Probni arak (3.), pa ispravi *gore*/*lijevo* u mm. Ako je pomak sve veći prema dnu, mjerilo ispisa nije 100 %. |
| Kopija se ne radi | `systemctl status spora-backup`, `journalctl -u spora-backup -n 20` |

---

## 6. Sigurnost ukratko

- Jedna lozinka (scrypt), sesija u `__Host-` kolačiću (HttpOnly, Secure, SameSite=Strict); na disku je samo SHA-256 tokena.
- Zaštita od CSRF-a (provjera izvora na svakom pisanju), ograničenje pokušaja prijave, stroga CSP pravila, bez vanjskih skripti, fontova i servisa.
- Fotografije se smanjuju na mobitelu prije slanja; time se brišu i EXIF/GPS podaci.
- Baza ne dopušta brisanje (okidači odbijaju `DELETE`); dnevnik aktivnosti i promjene zaliha se ne mogu ni mijenjati.
  „Brisanje" u aplikaciji znači *u smeće*, odakle se sve može vratiti.

---

## Nadogradnja s v1 na v2

Druga verzija ima novu, jednostavniju bazu. Stara baza se **ne pretvara**: ostaje sa strane, a nova se
puni iz handoffa (`seed`). Ako je stari servis pokrenut sa starom bazom, novi kod se namjerno ne diže
dok ovo ne napraviš (u zapisu: *This data folder holds Spora v1 data*).

```bash
sudo systemctl stop spora                 # ako je pokrenut (inače javi da nije - u redu)
sudo -iu deploy
cd ~/apps/spora
git pull
[ -d data ] && mv data data-v1            # stara baza ostaje u data-v1/ (ne briše se)
mkdir -m 700 -p data backups
node test.js                              # mora završiti s "0 failed"
node admin.js passwd --ask                # lozinka (može ista kao prije)
node admin.js seed                        # sojevi, lokacije, zalihe, recepti, 21 stavka (11 na polici)
node admin.js status
exit
sudo systemctl start spora                # ili: sudo systemctl enable --now spora (ako još nije bio uključen)
systemctl status spora                    # active (running)
```

Ako servis još nikad nije bio postavljen, nastavi s koracima 2c i 2d. Kad se uvjeriš da v2 radi,
`data-v1/` možeš i sam obrisati - aplikacija to nikad ne radi umjesto tebe.
