# Kâğıt Kalem

> **EN:** Real-time multiplayer paper-and-pencil games in the browser: 12 games, no sign-up, share a room link and play.
> Node.js + WebSocket (`ws`) with server-authoritative rules: every move is validated on the server, and each player only
> receives their own filtered view, so hidden information (ships, secret numbers, the spy's identity) never reaches other
> clients. Games are plug-in modules (`create` / `action` / `view`) on top of a shared core for rooms, lobby, reconnection,
> spectators, rematches and chat. Single dependency, no framework.

Arkadaşlarla tarayıcıda oynanan kâğıt-kalem oyunları. Üyelik yok, indirme yok: oyunu seç, oda kur, linki gönder.

## Oyunlar

| Oyun | Kişi | Özet |
|---|---|---|
| **Doldur & Bul** | 2 | Biri gizli sayıyı seçip 10×10 kâğıdını doldurur, diğeri o sayıyı “büyük / küçük” ipuçlarıyla bulmaya koşar. 100 kutuyu ilk dolduran kazanır. |
| **Amiral Battı** | 2 | 5 gemilik filo, gemiler birbirine değemez. **Hız modu**: sıra yok, ıskalayan kısa süre bekler, vuran hemen tekrar atar. **Klasik mod**: sırayla, vuran tekrar atar. |
| **Sayı Bulmaca** | 2 | İkiniz de rakamları farklı bir sayı seçersiniz, sonra aynı anda birbirinizinkini ararsınız. `+` doğru yer, `−` yanlış yer. Not defteri ile rakamları işaretleyebilirsin. |
| **İsim-Şehir** | 2–10 | Harf çekilir, kategoriler doldurulur. Bitiren STOP der, diğerlerine 5 sn kalır. Şüpheli cevaplar oylanır. Farklı cevap 10, aynı cevap 5, tek geçerli cevap 20 puan. |
| **Tombala** | 2–30 | Klasik 3 satırlık kart. Torbadan sayı çekilir; 1. Çinko, 2. Çinko ve Tombala. **Elle** modunda sayıları kendin kapatıp “Çinko!” dersin (yanlış alarm 5 sn ceza), **Otomatik** modda her şey kendiliğinden olur. Aynı sayıyla bitirenler ödülü paylaşır. |
| **Casus Kim?** | 3–10 | Herkes mekânı ve rolünü görür, casus görmez. Sorularla casusu bul: suçlama + oybirliği, ya da süre sonunda son oylama. Casus mekânı tahmin ederek kazanabilir. 30 Türkiye'ye özel mekân. |
| **Adam Asmaca Düellosu** | 2 | Birbirinize kelime yazar (ipucuyla ya da rastgele), aynı anda çözersiniz. 7 yanlışta asılırsın, yanlış kelime tahmini 2 hak götürür. İlk 2 (ya da 3) turu alan kazanır. |
| **Dört Bağlantı** | 2 | 7×6 tahta, 4'lüyü ilk yapan kazanır. **Satranç saati**: herkesin toplam süresi var, sadece kendi sırasında akar; istenirse hamle başına +2/+5 sn. |
| **Kutu Kapmaca** | 2–4 | Noktaları birleştir; kutunun 4. kenarını çizen kutuyu alır ve tekrar oynar. 4×4–6×6 tahta, hamle süresi dolarsa rastgele çizgi çekilir. |
| **Hedef Sayı** | 1–8 | 6 sayı ve bir hedef; kartları birleştirerek (+ − × ÷) hedefe en yakın sonucu bul. Tam isabet 10 (+2 ilk bulana). Tek başına da oynanır. |
| **Tahmin Yarışması** | 1–10 | “Ağrı Dağı kaç metre?” gibi 70+ sayısal soru; en yakın tahmin 3 puan, tam bilen +2. Tek başına da oynanır. |
| **Çiz-Tahmin** | 2–10 | Biri çizer, diğerleri yazarak tahmin eder. 180+ Türkçe kelime, zamanla açılan harf ipuçları, “çok yaklaştın” uyarısı, erken bilen daha çok puan alır. |

Ortak özellikler: 6 haneli oda kodu ve davet linki, sayfa yenilenince kaldığın yerden devam, izleyici modu (oda doluysa ya da oyun sürüyorsa), rövanş, oda sahibinin lobide ayar değiştirmesi, **oda sohbeti** (sağ alttaki baloncuk), ses aç/kapat, telefonda çalışan düzen.

## Çalıştırma

[Node.js](https://nodejs.org) 18 veya üstü gerekir.

```powershell
npm install
```

```powershell
npm start
```

Sonra tarayıcıda `http://localhost:3737` adresini aç.

## Arkadaşlarınla oynamak

**Aynı Wi-Fi'daysanız:** `npm start` çıktısında görünen `http://192.168.x.x:3737` adresini gönder. Windows güvenlik duvarı izin isterse “Özel ağlar” için izin ver.

**İnternet üzerinden (hızlı yol):** bilgisayarındaki sunucuyu geçici bir linkle dışarı aç:

```powershell
winget install --id Cloudflare.cloudflared
```

```powershell
cloudflared tunnel --url http://localhost:3737
```

Çıkan `https://….trycloudflare.com` linkini gönder. Bilgisayarın açık olduğu sürece çalışır.

**Kalıcı yol:** projeyi GitHub'a koyup Render, Railway veya Fly.io gibi bir serviste “Web Service” olarak yayınla. Build komutu `npm install`, start komutu `npm start`. Sunucu `PORT` ortam değişkenini kendisi okur.

## Yeni oyun eklemek

Her oyun iki dosyadan oluşur ve çekirdeğe dokunmadan eklenir:

1. **`server/games/<id>.js`**: kurallar. Şunları dışa verir:
   - `name`, `tagline`, `players: [en az, en çok]`, `minutes`, `howTo` (lobideki “Nasıl oynanır?”)
   - `settingsSchema`: lobideki ayarlar (`toggle`, `choice`, `multi`); çekirdek doğrular ve lobide çizer
   - `create(ctx, { ids, names, settings })`: oyun durumunu kurar
   - `action(oyun, ctx, oyuncuId, mesaj)`: tıklamaları işler, hata metni döndürebilir
   - `view(oyun, ctx, izleyenId)`: o kişiye ne görüneceği. **Gizli bilgi burada süzülür.** Ayrıca `status` (üst bar yazısı), `timer`, `countdown`, `result` alanları çekirdek tarafından gösterilir
   - `onLeave(oyun, ctx, oyuncuId)` (isteğe bağlı): `'continue'` ya da `'abort'`
   - Oyun bitince `finished = true` ve `result = { winners: [...], text }` yazar
   - `ctx`: `schedule(ms, fn)` (odanın tek zamanlayıcısı, süre bitişini döndürür), `cancel()`, `fx(olay)` (ses/animasyon olayı), `rand(n)`, `isConnected(id)`
2. **`public/js/games/<id>.js`**: arayüz. `KK.register({ id, accent, accentSoft, icon, mount, render, onFx, tick, unmount })`. `api.send({ a: '...' })` ile sunucuya hamle yollar.
3. `server/index.js` içindeki `GAME_IDS` listesine id'yi, `public/index.html`'e script ve css dosyasını ekle.

## Dosyalar

```
server/index.js            çekirdek: HTTP, WebSocket, odalar, lobi, rövanş
server/games/*.js          oyun kuralları (sunucu tarafı, hile yapılamaz)
public/index.html          ana sayfa + oda iskeleti
public/js/core.js          bağlantı, ana sayfa, lobi, üst bar, geri sayım, oyun sonu paneli
public/js/games/*.js       oyun arayüzleri
public/css/base.css        ortak kareli defter teması
public/css/<oyun>.css      oyuna özel stiller
```
