# homework-funny-face

Etkinlikler için bir fotoğraf kabini ve gösteri sistemi. Katılımcılar telefonlarıyla fotoğraf çeker. Fotoğraflar büyük ekranda (showroom) gerçek zamanlı olarak belirir ve bir yörüngede döner. Gösteri başlatılınca film jeneriği gibi bir final oynar: her fotoğrafa rastgele bir meme filtresi uygulanır.

Bun, React ve MediaPipe (Google'ın yüz bulma modeli) ile yapıldı.

## Sayfalar

| Adres | Ne işe yarar |
| --- | --- |
| `/camera` | Telefonla fotoğraf çekme (filtresiz önizleme) |
| `/showroom` | Büyük ekran: fotoğraflar canlı gelir, sırayla sahneye çıkar, yörüngede döner. "Başlat" ile gösteri başlar (iki kez onay ister). Sol üstteki QR'a basınca uzaktan taranacak kadar büyür, tekrar basınca küçülür. Sağ üstteki menü: katılma linki, bağlı cihazlar, fotoğraf sayısı, tüm fotoğrafları silme. En alttaki ince çubuk: her fotoğraf bir parça, turuncu = hazırlanıyor, beyaz = gösteriye hazır |

## Çalıştırma

```bash
bun install
bun start
```

Sunucu `http://localhost:3000` adresinde açılır (port `PORT` ile değiştirilebilir).

Telefonun kamerası sadece HTTPS'te çalışır. Bu yüzden telefonlar bir tünel (örneğin Cloudflare Tunnel) üzerinden bağlanır: tüneli `http://localhost:3000` adresine yönlendir. QR kodda tünelin sabit adresinin görünmesi için proje kökünde bir `.env` dosyasına yaz:

```
PUBLIC_URL=https://<tünel-adresi>
```

`PUBLIC_URL` yoksa QR kod, showroom'un açıldığı adresi gösterir.

## Nasıl çalışır

- Fotoğraflar `photos/` klasörüne `1.jpg`, `2.jpg`, … olarak kaydedilir. Bu klasör git'e girmez.
- En fazla 60 fotoğraf kabul edilir. Fotoğraf sayısı 30'a gelince ekrandaki her şey bir kez dağılır. Dönüş hızı da 30 fotoğrafta tam hıza ulaşır.
- Gösteri şu sırayla ilerler:
  1. Fotoğraflar durur, beyazlaşıp yıldıza dönüşür.
  2. Kamera aşağı iner: "You are the star." … "But not today."
  3. Her kişi için fotoğraf ile meme birleşiyormuş gibi görünür ve filtrelenmiş fotoğraf çıkar.
  4. Yapımcılar ve son ekran gelir.


### Bağlantı koparsa

- Telefon: fotoğraf önce telefonda saklanır, sonra gönderilir. Bağlantı yoksa telefonda bekler ve bağlantı gelince (sayfa yenilense bile) kendiliğinden gönderilir. Aynı fotoğraf iki kez kaydedilmez.
- Showroom: her fotoğrafın orijinali, filtrenin meme'i ve filtrelenmiş hali fotoğraf gelir gelmez bu bilgisayara indirilir/üretilir ve tarayıcının kalıcı deposuna yazılır. Sayfa yenilense de hiçbir şey yeniden işlenmez. İndirme ya da model yükleme başarısız olursa birkaç saniye sonra yeniden denenir.
- Gösteri: sadece bu yerel kopyaları kullanır. Çubuk tamamen beyazken "Başlat"a basıldıysa, gösteri sırasında internet gitse de gösteri sonuna kadar oynar.

## Yeni filtre eklemek

Filtreler [`src/filter.ts`](src/filter.ts) içinde. Her filtre iki parçadan oluşur: yüze çizilen bir `draw` fonksiyonu ve ona benzeyen bir meme görseli.

1. Meme görselini `src/memes/` içine koy. Sunucu onu `/memes/<dosya adı>` adresinden verir.
2. Yüze çizen bir `draw` fonksiyonu yaz. Örnekler: `drawClown`, `drawPoliteCat`.
3. `FILTERS` listesine `{ id, name, meme, draw }` olarak ekle.

Filtreler tekrarsız dağıtılır: tüm filtreler birer kez kullanılmadan aynı filtre tekrar gelmez.

## Dosyalar

- `src/index.ts`: sunucu (fotoğraf yükleme, WebSocket, fotoğraf silme komutu)
- `src/showroom.tsx`, `src/physics.ts`: büyük ekran (QR ve yönetim menüsü dahil) ve yörünge fiziği
- `src/cinema.tsx`: gösteri ve jenerik
- `src/filter.ts`, `src/memes/`: filtreler ve meme görselleri
- `src/camera.tsx`: telefon sayfası
