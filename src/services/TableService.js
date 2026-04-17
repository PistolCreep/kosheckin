const {
  addMinutesToTime,
  getMinutesBetweenTimes,
  isTimeWithinInterval,
  isTimeWithinWindow,
  timeToMinutes,
} = require('../utils/DateTimeHelper');

class TableService {
  constructor(tableRepository, reservationRepository) {
    this.tableRepository = tableRepository;
    this.reservationRepository = reservationRepository;
  }

  getTablesWithStatus(date, time = null) {
    const tables = this.tableRepository.findAll();
    const reservations = this.reservationRepository.findAllByDate(date);
    const reservationsByTableId = new Map();

    for (const reservation of reservations) {
      const items = reservationsByTableId.get(reservation.tableId) || [];
      items.push(reservation);
      reservationsByTableId.set(reservation.tableId, items);
    }

    return tables.map((table) => {
      const tableReservations = reservationsByTableId.get(table.id) || [];
      return time
        ? this.getTableStatusForDateAndTime(table, tableReservations, time)
        : this.getTableStatusForDate(table, tableReservations);
    });
  }

  getTableById(id) {
    return this.tableRepository.findById(id);
  }

  getTableStatusForDate(table, reservations) {
    return {
      ...table,
      status: reservations.length ? 'occupied' : 'free',
      reservationCount: reservations.length,
      previewReservation: reservations[0] || null,
      upcomingReservation: null,
    };
  }

  getTableStatusForDateAndTime(table, reservations, time) {
    const activeReservation = reservations.find((reservation) =>
      isTimeWithinInterval(time, reservation.startTime, reservation.endTime),
    ) || null;
    const activeReservationWithMeta = activeReservation
      ? {
        ...activeReservation,
        remainingMinutes: getMinutesBetweenTimes(time, activeReservation.endTime),
      }
      : null;

    const upcomingReservation = activeReservationWithMeta
      ? null
      : this.getUpcomingReservationWithinHour(reservations, time);

    const nextReservation = reservations.find(
      (reservation) => timeToMinutes(reservation.startTime) > timeToMinutes(time),
    ) || null;

    return {
      ...table,
      status: activeReservationWithMeta ? 'occupied' : upcomingReservation ? 'upcoming' : 'free',
      reservationCount: reservations.length,
      previewReservation: activeReservationWithMeta || upcomingReservation || nextReservation,
      activeReservation: activeReservationWithMeta,
      upcomingReservation,
    };
  }

  getUpcomingReservationWithinHour(reservations, time) {
    const windowEnd = addMinutesToTime(time, 60);
    return reservations.find((reservation) => (
      timeToMinutes(reservation.startTime) >= timeToMinutes(time)
      && isTimeWithinWindow(reservation.startTime, time, windowEnd)
    )) || null;
  }
}

module.exports = TableService;
