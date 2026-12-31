from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('stories', '0020_piece_fb_caption_piece_fb_on'),
    ]

    operations = [
        migrations.AddField(
            model_name='piece',
            name='author_photo',
            field=models.CharField(blank=True, default='', max_length=300),
        ),
        migrations.AddField(
            model_name='piece',
            name='review_to',
            field=models.CharField(blank=True, default='', max_length=80),
        ),
        migrations.AddField(
            model_name='piece',
            name='submitted_by',
            field=models.CharField(blank=True, default='', max_length=150),
        ),
    ]
