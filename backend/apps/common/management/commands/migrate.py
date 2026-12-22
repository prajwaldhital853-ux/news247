"""`migrate`, with the account table's history read the way it actually stands.

The sign-in app this project carries was written around its own user model, and
that model was laid onto the table the stock auth app had already built, so the
accounts keep their keys and the published pieces keep theirs. It also means every
migration a pre-swap database recorded is a child of `accounts.0001_initial`, a
row that database has never seen. Django checks recorded history before it will
run anything, and it aborts the whole deploy with

    InconsistentMigrationHistory: Migration admin.0001_initial is applied before
    its dependency accounts.0001_initial on database 'default'.

without saying what would satisfy it. This command satisfies it: the missing
ancestors of what is already recorded are applied first, for real, and the normal
run follows. Nothing is unrecorded and nothing is dropped, so the deploy repairs a
host's database instead of asking someone with a shell to rebuild it. A database
that is already straight, which covers a brand new one and every development copy
that grew up with the swap, is left alone.
"""

from django.core.management.commands.migrate import Command as CoreCommand
from django.db import connections
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.loader import MigrationLoader
from django.db.migrations.state import ProjectState


def missing_ancestors(connection):
    """Migrations that are not recorded, but that something recorded needs.

    Django's own check walks the same parents and stops at the first disagreement.
    Here the walk keeps going, because a swap this deep disagrees in several places
    at once, and applying one of them would still leave the deploy aborting.
    """
    loader = MigrationLoader(connection)
    recorded = set(loader.applied_migrations)
    needed = set()
    for node in recorded:
        if node not in loader.graph.node_map:
            # A migration recorded by an app this project no longer installs. Its
            # tables are somebody else's business now, and there is nothing here
            # that would run against them.
            continue
        for parent in loader.graph.node_map[node].parents:
            if parent not in recorded:
                needed.add(parent)
    return sorted(needed)


def baseline_state(executor, targets):
    """The project state a database at `targets`' ancestors actually holds.

    Django's own starting state takes every recorded migration, and here that is the
    wrong reading of the database: the pre-swap rows for admin and desk name
    `accounts.user`, an app the state does not have yet, and rendering it fails with
    a lazy reference error before a single statement runs. So the state is built from
    the ancestors of what is about to be applied and nothing else, which is what the
    tables on disk correspond to.
    """
    loader = executor.loader
    needed = set()
    for node in targets:
        needed.update(loader.graph.forwards_plan(node))
    recorded = loader.applied_migrations
    state = ProjectState(real_apps=loader.unmigrated_apps)
    # An empty-database plan over the leaf nodes is the order the graph wants; the
    # recorded part of this ancestry is what the database has really had run on it.
    empty_plan = executor.migration_plan(loader.graph.leaf_nodes(), clean_start=True)
    for migration, _ in empty_plan:
        node = (migration.app_label, migration.name)
        if node in needed and node in recorded:
            migration.mutate_state(state, preserve=False)
    return state


def reconcile(connection):
    """Apply what `missing_ancestors` found, and record it as applied."""
    targets = missing_ancestors(connection)
    if not targets:
        return []
    executor = MigrationExecutor(connection)
    # The plan is Django's own ordering, so a chain of two missing ancestors comes
    # up in the order the graph needs. `fake_initial` covers the other half of the
    # story: an ancestor whose tables are all standing already is a database that
    # was loaded by hand, and it is marked rather than built a second time.
    executor.migrate(
        targets,
        plan=executor.migration_plan(targets),
        state=baseline_state(executor, targets),
        fake_initial=True,
    )
    return targets


class Command(CoreCommand):
    def handle(self, *args, **options):
        targets = reconcile(connections[options['database']])
        if targets:
            self.stdout.write(
                self.style.MIGRATE_HEADING('Reconciled the recorded history:')
                + ' ' + ', '.join(f'{app}.{name}' for app, name in targets)
            )
        result = super().handle(*args, **options)
        if not options.get('dry_run') and not options.get('check') and options.get('database', 'default') == 'default':
            try:
                from stories.views import ensure_sections
                ensure_sections()
            except Exception as exc:
                self.stderr.write(f'Section seed skipped: {exc}')
            try:
                from stories.sample_news import seed_sample_news
                added = seed_sample_news()
                if added:
                    self.stdout.write(f'Seeded {added} sample news items on the empty news desk.')
            except Exception as exc:
                self.stderr.write(f'Sample news seed skipped: {exc}')
        return result
