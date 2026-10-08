import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

part 'app_database.g.dart';

/// Queued GPS pings that failed to send live (no signal / request
/// timeout) — flushed via POST /gps/pings/batch once connectivity
/// returns. `@DataClassName` pins the generated row class name
/// explicitly rather than relying on drift's default singularization.
@DataClassName('QueuedGpsPing')
class PendingGpsPings extends Table {
  IntColumn get id => integer().autoIncrement()();
  IntColumn get vehicleId => integer()();
  IntColumn get tripId => integer().nullable()();
  DateTimeColumn get ts => dateTime()();
  RealColumn get lat => real()();
  RealColumn get lng => real()();
  RealColumn get speedKmh => real().nullable()();
  TextColumn get eventType => text()();
  DateTimeColumn get queuedAt => dateTime().withDefault(currentDateAndTime)();
}

/// A field report submitted with no signal. The photo (if any) is copied
/// into this app's own documents directory by OfflineReportQueue before
/// this row is written — the camera plugin's original temp file isn't
/// guaranteed to survive until connectivity returns.
@DataClassName('QueuedFieldReport')
class PendingFieldReports extends Table {
  TextColumn get clientReportId => text()();
  RealColumn get lon => real()();
  RealColumn get lat => real()();
  RealColumn get gpsAccuracyM => real().nullable()();
  TextColumn get type => text()();
  TextColumn get severity => text()();
  TextColumn get note => text().nullable()();
  TextColumn get photoPath => text().nullable()();
  DateTimeColumn get capturedAt => dateTime()();
  DateTimeColumn get queuedAt => dateTime().withDefault(currentDateAndTime)();
  TextColumn get lastError => text().nullable()();

  @override
  Set<Column> get primaryKey => {clientReportId};
}

@DriftDatabase(tables: [PendingGpsPings, PendingFieldReports])
class AppDatabase extends _$AppDatabase {
  AppDatabase() : super(_openConnection());

  /// One instance for the whole app session — every repository/service
  /// that needs the offline queue reaches it here rather than each
  /// opening its own connection to the same sqlite file.
  static AppDatabase? _instance;
  static AppDatabase get instance => _instance ??= AppDatabase();

  @override
  int get schemaVersion => 1;

  // --- GPS ping queue ----------------------------------------------------

  Future<int> enqueuePing(PendingGpsPingsCompanion ping) => into(pendingGpsPings).insert(ping);

  Future<List<QueuedGpsPing>> allQueuedPings({int limit = 500}) =>
      (select(pendingGpsPings)..limit(limit)).get();

  Future<void> deletePings(Iterable<int> ids) =>
      (delete(pendingGpsPings)..where((t) => t.id.isIn(ids))).go();

  Stream<int> watchQueuedPingCount() =>
      select(pendingGpsPings).watch().map((rows) => rows.length);

  // --- Field report queue -------------------------------------------------

  Future<void> enqueueReport(PendingFieldReportsCompanion report) =>
      into(pendingFieldReports).insertOnConflictUpdate(report);

  Future<List<QueuedFieldReport>> allQueuedReports() => select(pendingFieldReports).get();

  Future<void> deleteReport(String clientReportId) =>
      (delete(pendingFieldReports)..where((t) => t.clientReportId.equals(clientReportId))).go();

  Future<void> markReportError(String clientReportId, String error) =>
      (update(pendingFieldReports)..where((t) => t.clientReportId.equals(clientReportId)))
          .write(PendingFieldReportsCompanion(lastError: Value(error)));

  Stream<int> watchQueuedReportCount() =>
      select(pendingFieldReports).watch().map((rows) => rows.length);

  /// Wipes both offline queues — used when a different person signs in, so
  /// one account's unsent reports/pings are never sent under another's token.
  Future<void> clearQueues() async {
    await delete(pendingFieldReports).go();
    await delete(pendingGpsPings).go();
  }

  /// Pings older than [cutoff] are useless for live tracking.
  Future<void> dropPingsOlderThan(DateTime cutoff) =>
      (delete(pendingGpsPings)..where((t) => t.ts.isSmallerThanValue(cutoff))).go();

  Stream<List<QueuedFieldReport>> watchQueuedReports() =>
      (select(pendingFieldReports)..orderBy([(t) => OrderingTerm.desc(t.queuedAt)])).watch();
}

LazyDatabase _openConnection() {
  return LazyDatabase(() async {
    final dbFolder = await getApplicationDocumentsDirectory();
    final file = File(p.join(dbFolder.path, 'pravaah_offline.sqlite'));
    return NativeDatabase.createInBackground(file);
  });
}
