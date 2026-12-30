from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('stories', '0017_sec3_rail_and_samples'),
    ]

    operations = [
        migrations.AddField(
            model_name='piece',
            name='correction',
            field=models.TextField(blank=True, default=''),
        ),
        migrations.AddField(
            model_name='piece',
            name='correction_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
