// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'app_database.dart';

// ignore_for_file: type=lint
class $PendingGpsPingsTable extends PendingGpsPings
    with TableInfo<$PendingGpsPingsTable, QueuedGpsPing> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PendingGpsPingsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
      'id', aliasedName, false,
      hasAutoIncrement: true,
      type: DriftSqlType.int,
      requiredDuringInsert: false,
      defaultConstraints:
          GeneratedColumn.constraintIsAlways('PRIMARY KEY AUTOINCREMENT'));
  static const VerificationMeta _vehicleIdMeta =
      const VerificationMeta('vehicleId');
  @override
  late final GeneratedColumn<int> vehicleId = GeneratedColumn<int>(
      'vehicle_id', aliasedName, false,
      type: DriftSqlType.int, requiredDuringInsert: true);
  static const VerificationMeta _tripIdMeta = const VerificationMeta('tripId');
  @override
  late final GeneratedColumn<int> tripId = GeneratedColumn<int>(
      'trip_id', aliasedName, true,
      type: DriftSqlType.int, requiredDuringInsert: false);
  static const VerificationMeta _tsMeta = const VerificationMeta('ts');
  @override
  late final GeneratedColumn<DateTime> ts = GeneratedColumn<DateTime>(
      'ts', aliasedName, false,
      type: DriftSqlType.dateTime, requiredDuringInsert: true);
  static const VerificationMeta _latMeta = const VerificationMeta('lat');
  @override
  late final GeneratedColumn<double> lat = GeneratedColumn<double>(
      'lat', aliasedName, false,
      type: DriftSqlType.double, requiredDuringInsert: true);
  static const VerificationMeta _lngMeta = const VerificationMeta('lng');
  @override
  late final GeneratedColumn<double> lng = GeneratedColumn<double>(
      'lng', aliasedName, false,
      type: DriftSqlType.double, requiredDuringInsert: true);
  static const VerificationMeta _speedKmhMeta =
      const VerificationMeta('speedKmh');
  @override
  late final GeneratedColumn<double> speedKmh = GeneratedColumn<double>(
      'speed_kmh', aliasedName, true,
      type: DriftSqlType.double, requiredDuringInsert: false);
  static const VerificationMeta _eventTypeMeta =
      const VerificationMeta('eventType');
  @override
  late final GeneratedColumn<String> eventType = GeneratedColumn<String>(
      'event_type', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _queuedAtMeta =
      const VerificationMeta('queuedAt');
  @override
  late final GeneratedColumn<DateTime> queuedAt = GeneratedColumn<DateTime>(
      'queued_at', aliasedName, false,
      type: DriftSqlType.dateTime,
      requiredDuringInsert: false,
      defaultValue: currentDateAndTime);
  @override
  List<GeneratedColumn> get $columns =>
      [id, vehicleId, tripId, ts, lat, lng, speedKmh, eventType, queuedAt];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'pending_gps_pings';
  @override
  VerificationContext validateIntegrity(Insertable<QueuedGpsPing> instance,
      {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('vehicle_id')) {
      context.handle(_vehicleIdMeta,
          vehicleId.isAcceptableOrUnknown(data['vehicle_id']!, _vehicleIdMeta));
    } else if (isInserting) {
      context.missing(_vehicleIdMeta);
    }
    if (data.containsKey('trip_id')) {
      context.handle(_tripIdMeta,
          tripId.isAcceptableOrUnknown(data['trip_id']!, _tripIdMeta));
    }
    if (data.containsKey('ts')) {
      context.handle(_tsMeta, ts.isAcceptableOrUnknown(data['ts']!, _tsMeta));
    } else if (isInserting) {
      context.missing(_tsMeta);
    }
    if (data.containsKey('lat')) {
      context.handle(
          _latMeta, lat.isAcceptableOrUnknown(data['lat']!, _latMeta));
    } else if (isInserting) {
      context.missing(_latMeta);
    }
    if (data.containsKey('lng')) {
      context.handle(
          _lngMeta, lng.isAcceptableOrUnknown(data['lng']!, _lngMeta));
    } else if (isInserting) {
      context.missing(_lngMeta);
    }
    if (data.containsKey('speed_kmh')) {
      context.handle(_speedKmhMeta,
          speedKmh.isAcceptableOrUnknown(data['speed_kmh']!, _speedKmhMeta));
    }
    if (data.containsKey('event_type')) {
      context.handle(_eventTypeMeta,
          eventType.isAcceptableOrUnknown(data['event_type']!, _eventTypeMeta));
    } else if (isInserting) {
      context.missing(_eventTypeMeta);
    }
    if (data.containsKey('queued_at')) {
      context.handle(_queuedAtMeta,
          queuedAt.isAcceptableOrUnknown(data['queued_at']!, _queuedAtMeta));
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  QueuedGpsPing map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return QueuedGpsPing(
      id: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}id'])!,
      vehicleId: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}vehicle_id'])!,
      tripId: attachedDatabase.typeMapping
          .read(DriftSqlType.int, data['${effectivePrefix}trip_id']),
      ts: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}ts'])!,
      lat: attachedDatabase.typeMapping
          .read(DriftSqlType.double, data['${effectivePrefix}lat'])!,
      lng: attachedDatabase.typeMapping
          .read(DriftSqlType.double, data['${effectivePrefix}lng'])!,
      speedKmh: attachedDatabase.typeMapping
          .read(DriftSqlType.double, data['${effectivePrefix}speed_kmh']),
      eventType: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}event_type'])!,
      queuedAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}queued_at'])!,
    );
  }

  @override
  $PendingGpsPingsTable createAlias(String alias) {
    return $PendingGpsPingsTable(attachedDatabase, alias);
  }
}

class QueuedGpsPing extends DataClass implements Insertable<QueuedGpsPing> {
  final int id;
  final int vehicleId;
  final int? tripId;
  final DateTime ts;
  final double lat;
  final double lng;
  final double? speedKmh;
  final String eventType;
  final DateTime queuedAt;
  const QueuedGpsPing(
      {required this.id,
      required this.vehicleId,
      this.tripId,
      required this.ts,
      required this.lat,
      required this.lng,
      this.speedKmh,
      required this.eventType,
      required this.queuedAt});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['vehicle_id'] = Variable<int>(vehicleId);
    if (!nullToAbsent || tripId != null) {
      map['trip_id'] = Variable<int>(tripId);
    }
    map['ts'] = Variable<DateTime>(ts);
    map['lat'] = Variable<double>(lat);
    map['lng'] = Variable<double>(lng);
    if (!nullToAbsent || speedKmh != null) {
      map['speed_kmh'] = Variable<double>(speedKmh);
    }
    map['event_type'] = Variable<String>(eventType);
    map['queued_at'] = Variable<DateTime>(queuedAt);
    return map;
  }

  PendingGpsPingsCompanion toCompanion(bool nullToAbsent) {
    return PendingGpsPingsCompanion(
      id: Value(id),
      vehicleId: Value(vehicleId),
      tripId:
          tripId == null && nullToAbsent ? const Value.absent() : Value(tripId),
      ts: Value(ts),
      lat: Value(lat),
      lng: Value(lng),
      speedKmh: speedKmh == null && nullToAbsent
          ? const Value.absent()
          : Value(speedKmh),
      eventType: Value(eventType),
      queuedAt: Value(queuedAt),
    );
  }

  factory QueuedGpsPing.fromJson(Map<String, dynamic> json,
      {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return QueuedGpsPing(
      id: serializer.fromJson<int>(json['id']),
      vehicleId: serializer.fromJson<int>(json['vehicleId']),
      tripId: serializer.fromJson<int?>(json['tripId']),
      ts: serializer.fromJson<DateTime>(json['ts']),
      lat: serializer.fromJson<double>(json['lat']),
      lng: serializer.fromJson<double>(json['lng']),
      speedKmh: serializer.fromJson<double?>(json['speedKmh']),
      eventType: serializer.fromJson<String>(json['eventType']),
      queuedAt: serializer.fromJson<DateTime>(json['queuedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'vehicleId': serializer.toJson<int>(vehicleId),
      'tripId': serializer.toJson<int?>(tripId),
      'ts': serializer.toJson<DateTime>(ts),
      'lat': serializer.toJson<double>(lat),
      'lng': serializer.toJson<double>(lng),
      'speedKmh': serializer.toJson<double?>(speedKmh),
      'eventType': serializer.toJson<String>(eventType),
      'queuedAt': serializer.toJson<DateTime>(queuedAt),
    };
  }

  QueuedGpsPing copyWith(
          {int? id,
          int? vehicleId,
          Value<int?> tripId = const Value.absent(),
          DateTime? ts,
          double? lat,
          double? lng,
          Value<double?> speedKmh = const Value.absent(),
          String? eventType,
          DateTime? queuedAt}) =>
      QueuedGpsPing(
        id: id ?? this.id,
        vehicleId: vehicleId ?? this.vehicleId,
        tripId: tripId.present ? tripId.value : this.tripId,
        ts: ts ?? this.ts,
        lat: lat ?? this.lat,
        lng: lng ?? this.lng,
        speedKmh: speedKmh.present ? speedKmh.value : this.speedKmh,
        eventType: eventType ?? this.eventType,
        queuedAt: queuedAt ?? this.queuedAt,
      );
  QueuedGpsPing copyWithCompanion(PendingGpsPingsCompanion data) {
    return QueuedGpsPing(
      id: data.id.present ? data.id.value : this.id,
      vehicleId: data.vehicleId.present ? data.vehicleId.value : this.vehicleId,
      tripId: data.tripId.present ? data.tripId.value : this.tripId,
      ts: data.ts.present ? data.ts.value : this.ts,
      lat: data.lat.present ? data.lat.value : this.lat,
      lng: data.lng.present ? data.lng.value : this.lng,
      speedKmh: data.speedKmh.present ? data.speedKmh.value : this.speedKmh,
      eventType: data.eventType.present ? data.eventType.value : this.eventType,
      queuedAt: data.queuedAt.present ? data.queuedAt.value : this.queuedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('QueuedGpsPing(')
          ..write('id: $id, ')
          ..write('vehicleId: $vehicleId, ')
          ..write('tripId: $tripId, ')
          ..write('ts: $ts, ')
          ..write('lat: $lat, ')
          ..write('lng: $lng, ')
          ..write('speedKmh: $speedKmh, ')
          ..write('eventType: $eventType, ')
          ..write('queuedAt: $queuedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
      id, vehicleId, tripId, ts, lat, lng, speedKmh, eventType, queuedAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is QueuedGpsPing &&
          other.id == this.id &&
          other.vehicleId == this.vehicleId &&
          other.tripId == this.tripId &&
          other.ts == this.ts &&
          other.lat == this.lat &&
          other.lng == this.lng &&
          other.speedKmh == this.speedKmh &&
          other.eventType == this.eventType &&
          other.queuedAt == this.queuedAt);
}

class PendingGpsPingsCompanion extends UpdateCompanion<QueuedGpsPing> {
  final Value<int> id;
  final Value<int> vehicleId;
  final Value<int?> tripId;
  final Value<DateTime> ts;
  final Value<double> lat;
  final Value<double> lng;
  final Value<double?> speedKmh;
  final Value<String> eventType;
  final Value<DateTime> queuedAt;
  const PendingGpsPingsCompanion({
    this.id = const Value.absent(),
    this.vehicleId = const Value.absent(),
    this.tripId = const Value.absent(),
    this.ts = const Value.absent(),
    this.lat = const Value.absent(),
    this.lng = const Value.absent(),
    this.speedKmh = const Value.absent(),
    this.eventType = const Value.absent(),
    this.queuedAt = const Value.absent(),
  });
  PendingGpsPingsCompanion.insert({
    this.id = const Value.absent(),
    required int vehicleId,
    this.tripId = const Value.absent(),
    required DateTime ts,
    required double lat,
    required double lng,
    this.speedKmh = const Value.absent(),
    required String eventType,
    this.queuedAt = const Value.absent(),
  })  : vehicleId = Value(vehicleId),
        ts = Value(ts),
        lat = Value(lat),
        lng = Value(lng),
        eventType = Value(eventType);
  static Insertable<QueuedGpsPing> custom({
    Expression<int>? id,
    Expression<int>? vehicleId,
    Expression<int>? tripId,
    Expression<DateTime>? ts,
    Expression<double>? lat,
    Expression<double>? lng,
    Expression<double>? speedKmh,
    Expression<String>? eventType,
    Expression<DateTime>? queuedAt,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (vehicleId != null) 'vehicle_id': vehicleId,
      if (tripId != null) 'trip_id': tripId,
      if (ts != null) 'ts': ts,
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
      if (speedKmh != null) 'speed_kmh': speedKmh,
      if (eventType != null) 'event_type': eventType,
      if (queuedAt != null) 'queued_at': queuedAt,
    });
  }

  PendingGpsPingsCompanion copyWith(
      {Value<int>? id,
      Value<int>? vehicleId,
      Value<int?>? tripId,
      Value<DateTime>? ts,
      Value<double>? lat,
      Value<double>? lng,
      Value<double?>? speedKmh,
      Value<String>? eventType,
      Value<DateTime>? queuedAt}) {
    return PendingGpsPingsCompanion(
      id: id ?? this.id,
      vehicleId: vehicleId ?? this.vehicleId,
      tripId: tripId ?? this.tripId,
      ts: ts ?? this.ts,
      lat: lat ?? this.lat,
      lng: lng ?? this.lng,
      speedKmh: speedKmh ?? this.speedKmh,
      eventType: eventType ?? this.eventType,
      queuedAt: queuedAt ?? this.queuedAt,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (vehicleId.present) {
      map['vehicle_id'] = Variable<int>(vehicleId.value);
    }
    if (tripId.present) {
      map['trip_id'] = Variable<int>(tripId.value);
    }
    if (ts.present) {
      map['ts'] = Variable<DateTime>(ts.value);
    }
    if (lat.present) {
      map['lat'] = Variable<double>(lat.value);
    }
    if (lng.present) {
      map['lng'] = Variable<double>(lng.value);
    }
    if (speedKmh.present) {
      map['speed_kmh'] = Variable<double>(speedKmh.value);
    }
    if (eventType.present) {
      map['event_type'] = Variable<String>(eventType.value);
    }
    if (queuedAt.present) {
      map['queued_at'] = Variable<DateTime>(queuedAt.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PendingGpsPingsCompanion(')
          ..write('id: $id, ')
          ..write('vehicleId: $vehicleId, ')
          ..write('tripId: $tripId, ')
          ..write('ts: $ts, ')
          ..write('lat: $lat, ')
          ..write('lng: $lng, ')
          ..write('speedKmh: $speedKmh, ')
          ..write('eventType: $eventType, ')
          ..write('queuedAt: $queuedAt')
          ..write(')'))
        .toString();
  }
}

class $PendingFieldReportsTable extends PendingFieldReports
    with TableInfo<$PendingFieldReportsTable, QueuedFieldReport> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PendingFieldReportsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _clientReportIdMeta =
      const VerificationMeta('clientReportId');
  @override
  late final GeneratedColumn<String> clientReportId = GeneratedColumn<String>(
      'client_report_id', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _lonMeta = const VerificationMeta('lon');
  @override
  late final GeneratedColumn<double> lon = GeneratedColumn<double>(
      'lon', aliasedName, false,
      type: DriftSqlType.double, requiredDuringInsert: true);
  static const VerificationMeta _latMeta = const VerificationMeta('lat');
  @override
  late final GeneratedColumn<double> lat = GeneratedColumn<double>(
      'lat', aliasedName, false,
      type: DriftSqlType.double, requiredDuringInsert: true);
  static const VerificationMeta _gpsAccuracyMMeta =
      const VerificationMeta('gpsAccuracyM');
  @override
  late final GeneratedColumn<double> gpsAccuracyM = GeneratedColumn<double>(
      'gps_accuracy_m', aliasedName, true,
      type: DriftSqlType.double, requiredDuringInsert: false);
  static const VerificationMeta _typeMeta = const VerificationMeta('type');
  @override
  late final GeneratedColumn<String> type = GeneratedColumn<String>(
      'type', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _severityMeta =
      const VerificationMeta('severity');
  @override
  late final GeneratedColumn<String> severity = GeneratedColumn<String>(
      'severity', aliasedName, false,
      type: DriftSqlType.string, requiredDuringInsert: true);
  static const VerificationMeta _noteMeta = const VerificationMeta('note');
  @override
  late final GeneratedColumn<String> note = GeneratedColumn<String>(
      'note', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _photoPathMeta =
      const VerificationMeta('photoPath');
  @override
  late final GeneratedColumn<String> photoPath = GeneratedColumn<String>(
      'photo_path', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  static const VerificationMeta _capturedAtMeta =
      const VerificationMeta('capturedAt');
  @override
  late final GeneratedColumn<DateTime> capturedAt = GeneratedColumn<DateTime>(
      'captured_at', aliasedName, false,
      type: DriftSqlType.dateTime, requiredDuringInsert: true);
  static const VerificationMeta _queuedAtMeta =
      const VerificationMeta('queuedAt');
  @override
  late final GeneratedColumn<DateTime> queuedAt = GeneratedColumn<DateTime>(
      'queued_at', aliasedName, false,
      type: DriftSqlType.dateTime,
      requiredDuringInsert: false,
      defaultValue: currentDateAndTime);
  static const VerificationMeta _lastErrorMeta =
      const VerificationMeta('lastError');
  @override
  late final GeneratedColumn<String> lastError = GeneratedColumn<String>(
      'last_error', aliasedName, true,
      type: DriftSqlType.string, requiredDuringInsert: false);
  @override
  List<GeneratedColumn> get $columns => [
        clientReportId,
        lon,
        lat,
        gpsAccuracyM,
        type,
        severity,
        note,
        photoPath,
        capturedAt,
        queuedAt,
        lastError
      ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'pending_field_reports';
  @override
  VerificationContext validateIntegrity(Insertable<QueuedFieldReport> instance,
      {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('client_report_id')) {
      context.handle(
          _clientReportIdMeta,
          clientReportId.isAcceptableOrUnknown(
              data['client_report_id']!, _clientReportIdMeta));
    } else if (isInserting) {
      context.missing(_clientReportIdMeta);
    }
    if (data.containsKey('lon')) {
      context.handle(
          _lonMeta, lon.isAcceptableOrUnknown(data['lon']!, _lonMeta));
    } else if (isInserting) {
      context.missing(_lonMeta);
    }
    if (data.containsKey('lat')) {
      context.handle(
          _latMeta, lat.isAcceptableOrUnknown(data['lat']!, _latMeta));
    } else if (isInserting) {
      context.missing(_latMeta);
    }
    if (data.containsKey('gps_accuracy_m')) {
      context.handle(
          _gpsAccuracyMMeta,
          gpsAccuracyM.isAcceptableOrUnknown(
              data['gps_accuracy_m']!, _gpsAccuracyMMeta));
    }
    if (data.containsKey('type')) {
      context.handle(
          _typeMeta, type.isAcceptableOrUnknown(data['type']!, _typeMeta));
    } else if (isInserting) {
      context.missing(_typeMeta);
    }
    if (data.containsKey('severity')) {
      context.handle(_severityMeta,
          severity.isAcceptableOrUnknown(data['severity']!, _severityMeta));
    } else if (isInserting) {
      context.missing(_severityMeta);
    }
    if (data.containsKey('note')) {
      context.handle(
          _noteMeta, note.isAcceptableOrUnknown(data['note']!, _noteMeta));
    }
    if (data.containsKey('photo_path')) {
      context.handle(_photoPathMeta,
          photoPath.isAcceptableOrUnknown(data['photo_path']!, _photoPathMeta));
    }
    if (data.containsKey('captured_at')) {
      context.handle(
          _capturedAtMeta,
          capturedAt.isAcceptableOrUnknown(
              data['captured_at']!, _capturedAtMeta));
    } else if (isInserting) {
      context.missing(_capturedAtMeta);
    }
    if (data.containsKey('queued_at')) {
      context.handle(_queuedAtMeta,
          queuedAt.isAcceptableOrUnknown(data['queued_at']!, _queuedAtMeta));
    }
    if (data.containsKey('last_error')) {
      context.handle(_lastErrorMeta,
          lastError.isAcceptableOrUnknown(data['last_error']!, _lastErrorMeta));
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {clientReportId};
  @override
  QueuedFieldReport map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return QueuedFieldReport(
      clientReportId: attachedDatabase.typeMapping.read(
          DriftSqlType.string, data['${effectivePrefix}client_report_id'])!,
      lon: attachedDatabase.typeMapping
          .read(DriftSqlType.double, data['${effectivePrefix}lon'])!,
      lat: attachedDatabase.typeMapping
          .read(DriftSqlType.double, data['${effectivePrefix}lat'])!,
      gpsAccuracyM: attachedDatabase.typeMapping
          .read(DriftSqlType.double, data['${effectivePrefix}gps_accuracy_m']),
      type: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}type'])!,
      severity: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}severity'])!,
      note: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}note']),
      photoPath: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}photo_path']),
      capturedAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}captured_at'])!,
      queuedAt: attachedDatabase.typeMapping
          .read(DriftSqlType.dateTime, data['${effectivePrefix}queued_at'])!,
      lastError: attachedDatabase.typeMapping
          .read(DriftSqlType.string, data['${effectivePrefix}last_error']),
    );
  }

  @override
  $PendingFieldReportsTable createAlias(String alias) {
    return $PendingFieldReportsTable(attachedDatabase, alias);
  }
}

class QueuedFieldReport extends DataClass
    implements Insertable<QueuedFieldReport> {
  final String clientReportId;
  final double lon;
  final double lat;
  final double? gpsAccuracyM;
  final String type;
  final String severity;
  final String? note;
  final String? photoPath;
  final DateTime capturedAt;
  final DateTime queuedAt;
  final String? lastError;
  const QueuedFieldReport(
      {required this.clientReportId,
      required this.lon,
      required this.lat,
      this.gpsAccuracyM,
      required this.type,
      required this.severity,
      this.note,
      this.photoPath,
      required this.capturedAt,
      required this.queuedAt,
      this.lastError});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['client_report_id'] = Variable<String>(clientReportId);
    map['lon'] = Variable<double>(lon);
    map['lat'] = Variable<double>(lat);
    if (!nullToAbsent || gpsAccuracyM != null) {
      map['gps_accuracy_m'] = Variable<double>(gpsAccuracyM);
    }
    map['type'] = Variable<String>(type);
    map['severity'] = Variable<String>(severity);
    if (!nullToAbsent || note != null) {
      map['note'] = Variable<String>(note);
    }
    if (!nullToAbsent || photoPath != null) {
      map['photo_path'] = Variable<String>(photoPath);
    }
    map['captured_at'] = Variable<DateTime>(capturedAt);
    map['queued_at'] = Variable<DateTime>(queuedAt);
    if (!nullToAbsent || lastError != null) {
      map['last_error'] = Variable<String>(lastError);
    }
    return map;
  }

  PendingFieldReportsCompanion toCompanion(bool nullToAbsent) {
    return PendingFieldReportsCompanion(
      clientReportId: Value(clientReportId),
      lon: Value(lon),
      lat: Value(lat),
      gpsAccuracyM: gpsAccuracyM == null && nullToAbsent
          ? const Value.absent()
          : Value(gpsAccuracyM),
      type: Value(type),
      severity: Value(severity),
      note: note == null && nullToAbsent ? const Value.absent() : Value(note),
      photoPath: photoPath == null && nullToAbsent
          ? const Value.absent()
          : Value(photoPath),
      capturedAt: Value(capturedAt),
      queuedAt: Value(queuedAt),
      lastError: lastError == null && nullToAbsent
          ? const Value.absent()
          : Value(lastError),
    );
  }

  factory QueuedFieldReport.fromJson(Map<String, dynamic> json,
      {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return QueuedFieldReport(
      clientReportId: serializer.fromJson<String>(json['clientReportId']),
      lon: serializer.fromJson<double>(json['lon']),
      lat: serializer.fromJson<double>(json['lat']),
      gpsAccuracyM: serializer.fromJson<double?>(json['gpsAccuracyM']),
      type: serializer.fromJson<String>(json['type']),
      severity: serializer.fromJson<String>(json['severity']),
      note: serializer.fromJson<String?>(json['note']),
      photoPath: serializer.fromJson<String?>(json['photoPath']),
      capturedAt: serializer.fromJson<DateTime>(json['capturedAt']),
      queuedAt: serializer.fromJson<DateTime>(json['queuedAt']),
      lastError: serializer.fromJson<String?>(json['lastError']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'clientReportId': serializer.toJson<String>(clientReportId),
      'lon': serializer.toJson<double>(lon),
      'lat': serializer.toJson<double>(lat),
      'gpsAccuracyM': serializer.toJson<double?>(gpsAccuracyM),
      'type': serializer.toJson<String>(type),
      'severity': serializer.toJson<String>(severity),
      'note': serializer.toJson<String?>(note),
      'photoPath': serializer.toJson<String?>(photoPath),
      'capturedAt': serializer.toJson<DateTime>(capturedAt),
      'queuedAt': serializer.toJson<DateTime>(queuedAt),
      'lastError': serializer.toJson<String?>(lastError),
    };
  }

  QueuedFieldReport copyWith(
          {String? clientReportId,
          double? lon,
          double? lat,
          Value<double?> gpsAccuracyM = const Value.absent(),
          String? type,
          String? severity,
          Value<String?> note = const Value.absent(),
          Value<String?> photoPath = const Value.absent(),
          DateTime? capturedAt,
          DateTime? queuedAt,
          Value<String?> lastError = const Value.absent()}) =>
      QueuedFieldReport(
        clientReportId: clientReportId ?? this.clientReportId,
        lon: lon ?? this.lon,
        lat: lat ?? this.lat,
        gpsAccuracyM:
            gpsAccuracyM.present ? gpsAccuracyM.value : this.gpsAccuracyM,
        type: type ?? this.type,
        severity: severity ?? this.severity,
        note: note.present ? note.value : this.note,
        photoPath: photoPath.present ? photoPath.value : this.photoPath,
        capturedAt: capturedAt ?? this.capturedAt,
        queuedAt: queuedAt ?? this.queuedAt,
        lastError: lastError.present ? lastError.value : this.lastError,
      );
  QueuedFieldReport copyWithCompanion(PendingFieldReportsCompanion data) {
    return QueuedFieldReport(
      clientReportId: data.clientReportId.present
          ? data.clientReportId.value
          : this.clientReportId,
      lon: data.lon.present ? data.lon.value : this.lon,
      lat: data.lat.present ? data.lat.value : this.lat,
      gpsAccuracyM: data.gpsAccuracyM.present
          ? data.gpsAccuracyM.value
          : this.gpsAccuracyM,
      type: data.type.present ? data.type.value : this.type,
      severity: data.severity.present ? data.severity.value : this.severity,
      note: data.note.present ? data.note.value : this.note,
      photoPath: data.photoPath.present ? data.photoPath.value : this.photoPath,
      capturedAt:
          data.capturedAt.present ? data.capturedAt.value : this.capturedAt,
      queuedAt: data.queuedAt.present ? data.queuedAt.value : this.queuedAt,
      lastError: data.lastError.present ? data.lastError.value : this.lastError,
    );
  }

  @override
  String toString() {
    return (StringBuffer('QueuedFieldReport(')
          ..write('clientReportId: $clientReportId, ')
          ..write('lon: $lon, ')
          ..write('lat: $lat, ')
          ..write('gpsAccuracyM: $gpsAccuracyM, ')
          ..write('type: $type, ')
          ..write('severity: $severity, ')
          ..write('note: $note, ')
          ..write('photoPath: $photoPath, ')
          ..write('capturedAt: $capturedAt, ')
          ..write('queuedAt: $queuedAt, ')
          ..write('lastError: $lastError')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(clientReportId, lon, lat, gpsAccuracyM, type,
      severity, note, photoPath, capturedAt, queuedAt, lastError);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is QueuedFieldReport &&
          other.clientReportId == this.clientReportId &&
          other.lon == this.lon &&
          other.lat == this.lat &&
          other.gpsAccuracyM == this.gpsAccuracyM &&
          other.type == this.type &&
          other.severity == this.severity &&
          other.note == this.note &&
          other.photoPath == this.photoPath &&
          other.capturedAt == this.capturedAt &&
          other.queuedAt == this.queuedAt &&
          other.lastError == this.lastError);
}

class PendingFieldReportsCompanion extends UpdateCompanion<QueuedFieldReport> {
  final Value<String> clientReportId;
  final Value<double> lon;
  final Value<double> lat;
  final Value<double?> gpsAccuracyM;
  final Value<String> type;
  final Value<String> severity;
  final Value<String?> note;
  final Value<String?> photoPath;
  final Value<DateTime> capturedAt;
  final Value<DateTime> queuedAt;
  final Value<String?> lastError;
  final Value<int> rowid;
  const PendingFieldReportsCompanion({
    this.clientReportId = const Value.absent(),
    this.lon = const Value.absent(),
    this.lat = const Value.absent(),
    this.gpsAccuracyM = const Value.absent(),
    this.type = const Value.absent(),
    this.severity = const Value.absent(),
    this.note = const Value.absent(),
    this.photoPath = const Value.absent(),
    this.capturedAt = const Value.absent(),
    this.queuedAt = const Value.absent(),
    this.lastError = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  PendingFieldReportsCompanion.insert({
    required String clientReportId,
    required double lon,
    required double lat,
    this.gpsAccuracyM = const Value.absent(),
    required String type,
    required String severity,
    this.note = const Value.absent(),
    this.photoPath = const Value.absent(),
    required DateTime capturedAt,
    this.queuedAt = const Value.absent(),
    this.lastError = const Value.absent(),
    this.rowid = const Value.absent(),
  })  : clientReportId = Value(clientReportId),
        lon = Value(lon),
        lat = Value(lat),
        type = Value(type),
        severity = Value(severity),
        capturedAt = Value(capturedAt);
  static Insertable<QueuedFieldReport> custom({
    Expression<String>? clientReportId,
    Expression<double>? lon,
    Expression<double>? lat,
    Expression<double>? gpsAccuracyM,
    Expression<String>? type,
    Expression<String>? severity,
    Expression<String>? note,
    Expression<String>? photoPath,
    Expression<DateTime>? capturedAt,
    Expression<DateTime>? queuedAt,
    Expression<String>? lastError,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (clientReportId != null) 'client_report_id': clientReportId,
      if (lon != null) 'lon': lon,
      if (lat != null) 'lat': lat,
      if (gpsAccuracyM != null) 'gps_accuracy_m': gpsAccuracyM,
      if (type != null) 'type': type,
      if (severity != null) 'severity': severity,
      if (note != null) 'note': note,
      if (photoPath != null) 'photo_path': photoPath,
      if (capturedAt != null) 'captured_at': capturedAt,
      if (queuedAt != null) 'queued_at': queuedAt,
      if (lastError != null) 'last_error': lastError,
      if (rowid != null) 'rowid': rowid,
    });
  }

  PendingFieldReportsCompanion copyWith(
      {Value<String>? clientReportId,
      Value<double>? lon,
      Value<double>? lat,
      Value<double?>? gpsAccuracyM,
      Value<String>? type,
      Value<String>? severity,
      Value<String?>? note,
      Value<String?>? photoPath,
      Value<DateTime>? capturedAt,
      Value<DateTime>? queuedAt,
      Value<String?>? lastError,
      Value<int>? rowid}) {
    return PendingFieldReportsCompanion(
      clientReportId: clientReportId ?? this.clientReportId,
      lon: lon ?? this.lon,
      lat: lat ?? this.lat,
      gpsAccuracyM: gpsAccuracyM ?? this.gpsAccuracyM,
      type: type ?? this.type,
      severity: severity ?? this.severity,
      note: note ?? this.note,
      photoPath: photoPath ?? this.photoPath,
      capturedAt: capturedAt ?? this.capturedAt,
      queuedAt: queuedAt ?? this.queuedAt,
      lastError: lastError ?? this.lastError,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (clientReportId.present) {
      map['client_report_id'] = Variable<String>(clientReportId.value);
    }
    if (lon.present) {
      map['lon'] = Variable<double>(lon.value);
    }
    if (lat.present) {
      map['lat'] = Variable<double>(lat.value);
    }
    if (gpsAccuracyM.present) {
      map['gps_accuracy_m'] = Variable<double>(gpsAccuracyM.value);
    }
    if (type.present) {
      map['type'] = Variable<String>(type.value);
    }
    if (severity.present) {
      map['severity'] = Variable<String>(severity.value);
    }
    if (note.present) {
      map['note'] = Variable<String>(note.value);
    }
    if (photoPath.present) {
      map['photo_path'] = Variable<String>(photoPath.value);
    }
    if (capturedAt.present) {
      map['captured_at'] = Variable<DateTime>(capturedAt.value);
    }
    if (queuedAt.present) {
      map['queued_at'] = Variable<DateTime>(queuedAt.value);
    }
    if (lastError.present) {
      map['last_error'] = Variable<String>(lastError.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PendingFieldReportsCompanion(')
          ..write('clientReportId: $clientReportId, ')
          ..write('lon: $lon, ')
          ..write('lat: $lat, ')
          ..write('gpsAccuracyM: $gpsAccuracyM, ')
          ..write('type: $type, ')
          ..write('severity: $severity, ')
          ..write('note: $note, ')
          ..write('photoPath: $photoPath, ')
          ..write('capturedAt: $capturedAt, ')
          ..write('queuedAt: $queuedAt, ')
          ..write('lastError: $lastError, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

abstract class _$AppDatabase extends GeneratedDatabase {
  _$AppDatabase(QueryExecutor e) : super(e);
  $AppDatabaseManager get managers => $AppDatabaseManager(this);
  late final $PendingGpsPingsTable pendingGpsPings =
      $PendingGpsPingsTable(this);
  late final $PendingFieldReportsTable pendingFieldReports =
      $PendingFieldReportsTable(this);
  @override
  Iterable<TableInfo<Table, Object?>> get allTables =>
      allSchemaEntities.whereType<TableInfo<Table, Object?>>();
  @override
  List<DatabaseSchemaEntity> get allSchemaEntities =>
      [pendingGpsPings, pendingFieldReports];
}

typedef $$PendingGpsPingsTableCreateCompanionBuilder = PendingGpsPingsCompanion
    Function({
  Value<int> id,
  required int vehicleId,
  Value<int?> tripId,
  required DateTime ts,
  required double lat,
  required double lng,
  Value<double?> speedKmh,
  required String eventType,
  Value<DateTime> queuedAt,
});
typedef $$PendingGpsPingsTableUpdateCompanionBuilder = PendingGpsPingsCompanion
    Function({
  Value<int> id,
  Value<int> vehicleId,
  Value<int?> tripId,
  Value<DateTime> ts,
  Value<double> lat,
  Value<double> lng,
  Value<double?> speedKmh,
  Value<String> eventType,
  Value<DateTime> queuedAt,
});

class $$PendingGpsPingsTableTableManager extends RootTableManager<
    _$AppDatabase,
    $PendingGpsPingsTable,
    QueuedGpsPing,
    $$PendingGpsPingsTableFilterComposer,
    $$PendingGpsPingsTableOrderingComposer,
    $$PendingGpsPingsTableCreateCompanionBuilder,
    $$PendingGpsPingsTableUpdateCompanionBuilder> {
  $$PendingGpsPingsTableTableManager(
      _$AppDatabase db, $PendingGpsPingsTable table)
      : super(TableManagerState(
          db: db,
          table: table,
          filteringComposer:
              $$PendingGpsPingsTableFilterComposer(ComposerState(db, table)),
          orderingComposer:
              $$PendingGpsPingsTableOrderingComposer(ComposerState(db, table)),
          updateCompanionCallback: ({
            Value<int> id = const Value.absent(),
            Value<int> vehicleId = const Value.absent(),
            Value<int?> tripId = const Value.absent(),
            Value<DateTime> ts = const Value.absent(),
            Value<double> lat = const Value.absent(),
            Value<double> lng = const Value.absent(),
            Value<double?> speedKmh = const Value.absent(),
            Value<String> eventType = const Value.absent(),
            Value<DateTime> queuedAt = const Value.absent(),
          }) =>
              PendingGpsPingsCompanion(
            id: id,
            vehicleId: vehicleId,
            tripId: tripId,
            ts: ts,
            lat: lat,
            lng: lng,
            speedKmh: speedKmh,
            eventType: eventType,
            queuedAt: queuedAt,
          ),
          createCompanionCallback: ({
            Value<int> id = const Value.absent(),
            required int vehicleId,
            Value<int?> tripId = const Value.absent(),
            required DateTime ts,
            required double lat,
            required double lng,
            Value<double?> speedKmh = const Value.absent(),
            required String eventType,
            Value<DateTime> queuedAt = const Value.absent(),
          }) =>
              PendingGpsPingsCompanion.insert(
            id: id,
            vehicleId: vehicleId,
            tripId: tripId,
            ts: ts,
            lat: lat,
            lng: lng,
            speedKmh: speedKmh,
            eventType: eventType,
            queuedAt: queuedAt,
          ),
        ));
}

class $$PendingGpsPingsTableFilterComposer
    extends FilterComposer<_$AppDatabase, $PendingGpsPingsTable> {
  $$PendingGpsPingsTableFilterComposer(super.$state);
  ColumnFilters<int> get id => $state.composableBuilder(
      column: $state.table.id,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<int> get vehicleId => $state.composableBuilder(
      column: $state.table.vehicleId,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<int> get tripId => $state.composableBuilder(
      column: $state.table.tripId,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<DateTime> get ts => $state.composableBuilder(
      column: $state.table.ts,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<double> get lat => $state.composableBuilder(
      column: $state.table.lat,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<double> get lng => $state.composableBuilder(
      column: $state.table.lng,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<double> get speedKmh => $state.composableBuilder(
      column: $state.table.speedKmh,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<String> get eventType => $state.composableBuilder(
      column: $state.table.eventType,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<DateTime> get queuedAt => $state.composableBuilder(
      column: $state.table.queuedAt,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));
}

class $$PendingGpsPingsTableOrderingComposer
    extends OrderingComposer<_$AppDatabase, $PendingGpsPingsTable> {
  $$PendingGpsPingsTableOrderingComposer(super.$state);
  ColumnOrderings<int> get id => $state.composableBuilder(
      column: $state.table.id,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<int> get vehicleId => $state.composableBuilder(
      column: $state.table.vehicleId,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<int> get tripId => $state.composableBuilder(
      column: $state.table.tripId,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<DateTime> get ts => $state.composableBuilder(
      column: $state.table.ts,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<double> get lat => $state.composableBuilder(
      column: $state.table.lat,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<double> get lng => $state.composableBuilder(
      column: $state.table.lng,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<double> get speedKmh => $state.composableBuilder(
      column: $state.table.speedKmh,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<String> get eventType => $state.composableBuilder(
      column: $state.table.eventType,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<DateTime> get queuedAt => $state.composableBuilder(
      column: $state.table.queuedAt,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));
}

typedef $$PendingFieldReportsTableCreateCompanionBuilder
    = PendingFieldReportsCompanion Function({
  required String clientReportId,
  required double lon,
  required double lat,
  Value<double?> gpsAccuracyM,
  required String type,
  required String severity,
  Value<String?> note,
  Value<String?> photoPath,
  required DateTime capturedAt,
  Value<DateTime> queuedAt,
  Value<String?> lastError,
  Value<int> rowid,
});
typedef $$PendingFieldReportsTableUpdateCompanionBuilder
    = PendingFieldReportsCompanion Function({
  Value<String> clientReportId,
  Value<double> lon,
  Value<double> lat,
  Value<double?> gpsAccuracyM,
  Value<String> type,
  Value<String> severity,
  Value<String?> note,
  Value<String?> photoPath,
  Value<DateTime> capturedAt,
  Value<DateTime> queuedAt,
  Value<String?> lastError,
  Value<int> rowid,
});

class $$PendingFieldReportsTableTableManager extends RootTableManager<
    _$AppDatabase,
    $PendingFieldReportsTable,
    QueuedFieldReport,
    $$PendingFieldReportsTableFilterComposer,
    $$PendingFieldReportsTableOrderingComposer,
    $$PendingFieldReportsTableCreateCompanionBuilder,
    $$PendingFieldReportsTableUpdateCompanionBuilder> {
  $$PendingFieldReportsTableTableManager(
      _$AppDatabase db, $PendingFieldReportsTable table)
      : super(TableManagerState(
          db: db,
          table: table,
          filteringComposer: $$PendingFieldReportsTableFilterComposer(
              ComposerState(db, table)),
          orderingComposer: $$PendingFieldReportsTableOrderingComposer(
              ComposerState(db, table)),
          updateCompanionCallback: ({
            Value<String> clientReportId = const Value.absent(),
            Value<double> lon = const Value.absent(),
            Value<double> lat = const Value.absent(),
            Value<double?> gpsAccuracyM = const Value.absent(),
            Value<String> type = const Value.absent(),
            Value<String> severity = const Value.absent(),
            Value<String?> note = const Value.absent(),
            Value<String?> photoPath = const Value.absent(),
            Value<DateTime> capturedAt = const Value.absent(),
            Value<DateTime> queuedAt = const Value.absent(),
            Value<String?> lastError = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) =>
              PendingFieldReportsCompanion(
            clientReportId: clientReportId,
            lon: lon,
            lat: lat,
            gpsAccuracyM: gpsAccuracyM,
            type: type,
            severity: severity,
            note: note,
            photoPath: photoPath,
            capturedAt: capturedAt,
            queuedAt: queuedAt,
            lastError: lastError,
            rowid: rowid,
          ),
          createCompanionCallback: ({
            required String clientReportId,
            required double lon,
            required double lat,
            Value<double?> gpsAccuracyM = const Value.absent(),
            required String type,
            required String severity,
            Value<String?> note = const Value.absent(),
            Value<String?> photoPath = const Value.absent(),
            required DateTime capturedAt,
            Value<DateTime> queuedAt = const Value.absent(),
            Value<String?> lastError = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) =>
              PendingFieldReportsCompanion.insert(
            clientReportId: clientReportId,
            lon: lon,
            lat: lat,
            gpsAccuracyM: gpsAccuracyM,
            type: type,
            severity: severity,
            note: note,
            photoPath: photoPath,
            capturedAt: capturedAt,
            queuedAt: queuedAt,
            lastError: lastError,
            rowid: rowid,
          ),
        ));
}

class $$PendingFieldReportsTableFilterComposer
    extends FilterComposer<_$AppDatabase, $PendingFieldReportsTable> {
  $$PendingFieldReportsTableFilterComposer(super.$state);
  ColumnFilters<String> get clientReportId => $state.composableBuilder(
      column: $state.table.clientReportId,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<double> get lon => $state.composableBuilder(
      column: $state.table.lon,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<double> get lat => $state.composableBuilder(
      column: $state.table.lat,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<double> get gpsAccuracyM => $state.composableBuilder(
      column: $state.table.gpsAccuracyM,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<String> get type => $state.composableBuilder(
      column: $state.table.type,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<String> get severity => $state.composableBuilder(
      column: $state.table.severity,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<String> get note => $state.composableBuilder(
      column: $state.table.note,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<String> get photoPath => $state.composableBuilder(
      column: $state.table.photoPath,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<DateTime> get capturedAt => $state.composableBuilder(
      column: $state.table.capturedAt,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<DateTime> get queuedAt => $state.composableBuilder(
      column: $state.table.queuedAt,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));

  ColumnFilters<String> get lastError => $state.composableBuilder(
      column: $state.table.lastError,
      builder: (column, joinBuilders) =>
          ColumnFilters(column, joinBuilders: joinBuilders));
}

class $$PendingFieldReportsTableOrderingComposer
    extends OrderingComposer<_$AppDatabase, $PendingFieldReportsTable> {
  $$PendingFieldReportsTableOrderingComposer(super.$state);
  ColumnOrderings<String> get clientReportId => $state.composableBuilder(
      column: $state.table.clientReportId,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<double> get lon => $state.composableBuilder(
      column: $state.table.lon,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<double> get lat => $state.composableBuilder(
      column: $state.table.lat,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<double> get gpsAccuracyM => $state.composableBuilder(
      column: $state.table.gpsAccuracyM,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<String> get type => $state.composableBuilder(
      column: $state.table.type,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<String> get severity => $state.composableBuilder(
      column: $state.table.severity,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<String> get note => $state.composableBuilder(
      column: $state.table.note,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<String> get photoPath => $state.composableBuilder(
      column: $state.table.photoPath,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<DateTime> get capturedAt => $state.composableBuilder(
      column: $state.table.capturedAt,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<DateTime> get queuedAt => $state.composableBuilder(
      column: $state.table.queuedAt,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));

  ColumnOrderings<String> get lastError => $state.composableBuilder(
      column: $state.table.lastError,
      builder: (column, joinBuilders) =>
          ColumnOrderings(column, joinBuilders: joinBuilders));
}

class $AppDatabaseManager {
  final _$AppDatabase _db;
  $AppDatabaseManager(this._db);
  $$PendingGpsPingsTableTableManager get pendingGpsPings =>
      $$PendingGpsPingsTableTableManager(_db, _db.pendingGpsPings);
  $$PendingFieldReportsTableTableManager get pendingFieldReports =>
      $$PendingFieldReportsTableTableManager(_db, _db.pendingFieldReports);
}
