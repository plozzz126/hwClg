from decimal import Decimal
from io import BytesIO
from urllib.error import URLError
from urllib.request import Request, urlopen

from PIL import Image, UnidentifiedImageError

from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError

from main.models import Category, Product

DEMO = {
    ("Гаджеты", "gadgets"): [
        ("Беспроводные наушники Pulse", "pulse-headphones", "34990", "Активное шумоподавление, до 30 часов работы и быстрая зарядка за 10 минут."),
        ("Умные часы Orbit 2", "orbit-2-watch", "59990", "AMOLED-экран, пульсометр, GPS и защита от воды 5 ATM."),
        ("Портативная колонка Wave", "wave-speaker", "18990", "Объёмный звук 360°, защита IP67 и 16 часов музыки."),
        ("Компактная клавиатура Tactile", "tactile-keyboard", "27490", "Светлая клавиатура с низкопрофильными клавишами для работы и учёбы. Компактный корпус оставляет больше места на столе."),
        ("Беспроводная мышь Glide", "glide-mouse", "12990", "Сенсор 26 000 DPI, вес 58 г и до 90 часов без подзарядки."),
    ],
    ("Одежда", "clothes"): [
        ("Худи Oversize Cloud", "cloud-hoodie", "21990", "Плотный хлопок 420 г/м², свободный крой и мягкий начёс внутри."),
        ("Футболка Basic Heavy", "basic-heavy-tee", "8990", "Плотная футболка из органического хлопка, не теряет форму после стирок."),
        ("Куртка Urban Black", "shell-light-jacket", "64990", "Чёрная куртка с отложным воротником, застёжкой на молнию и боковыми карманами. Для повседневных образов в прохладную погоду."),
        ("Кроссовки Run Flow", "run-flow-sneakers", "45990", "Лёгкая пена в подошве и дышащий верх из сетки."),
    ],
    ("Дом", "home"): [
        ("Лампа Halo", "halo-lamp", "16490", "Лаконичный светильник с чёрным металлическим плафоном. Для освещения зоны чтения или рабочего пространства."),
        ("Керамическая кружка Clay", "clay-mug", "4990", "Ручная работа, 350 мл, можно мыть в посудомоечной машине."),
        ("Аромасвеча Forest", "forest-candle", "7490", "Соевый воск, ноты кедра и мха, 45 часов горения."),
    ],
}

# Фото Unsplash сохраняются локально; при просмотре магазина интернет не нужен.
PHOTO_IDS = {
    "pulse-headphones": "1505740420928-5e560c06d30e",
    "orbit-2-watch": "1434494878577-86c23bcb06b9",
    "wave-speaker": "1608043152269-423dbba4e7e1",
    "tactile-keyboard": "1587829741301-dc798b83add3",
    "glide-mouse": "1527814050087-3793815479db",
    "cloud-hoodie": "1556821840-3a63f95609a7",
    "basic-heavy-tee": "1521572163474-6864f9cf17ab",
    "shell-light-jacket": "1551028719-00167b16eac5",
    "run-flow-sneakers": "1542291026-7eec264c27ff",
    "halo-lamp": "1507473885765-e6ed057f782c",
    "clay-mug": "1514228742587-6b1558fcca3d",
    "forest-candle": "1603006905003-be475563bc59",
}


def download_photo(slug):
    url = (
        f"https://images.unsplash.com/photo-{PHOTO_IDS[slug]}"
        "?fit=crop&w=900&h=900&q=85&fm=jpg"
    )
    request = Request(url, headers={"User-Agent": "EcommerceStore-DemoCatalog/1.0"})
    try:
        with urlopen(request, timeout=30) as response:
            content = response.read()
        with Image.open(BytesIO(content)) as image:
            image.verify()
    except (URLError, OSError, UnidentifiedImageError) as exc:
        raise CommandError(
            f"Не удалось загрузить фото для {slug}: {exc}. "
            "Проверьте соединение и повторите seed_demo."
        ) from exc
    return content


class Command(BaseCommand):
    help = "Добавляет демонстрационные товары с фото без дубликатов. Для загрузки фото нужен интернет."

    def handle(self, *args, **options):
        created = 0
        images_added = 0
        for (cat_name, cat_slug), products in DEMO.items():
            category = (
                Category.objects.filter(name=cat_name).first()
                or Category.objects.get_or_create(slug=cat_slug, defaults={"name": cat_name})[0]
            )
            for name, slug, price, description in products:
                product, was_created = Product.objects.get_or_create(
                    slug=slug,
                    defaults={
                        "category": category, "name": name,
                        "price": Decimal(price), "description": description,
                    },
                )
                created += was_created
                if not product.image or not product.image.storage.exists(product.image.name):
                    content = download_photo(slug)
                    product.image.save(f"demo/{slug}.jpg", ContentFile(content))
                    images_added += 1
                    self.stdout.write(f"Фото добавлено: {product.name}")
        self.stdout.write(self.style.SUCCESS(
            f"Готово: добавлено товаров — {created}, фотографий — {images_added}."
        ))
