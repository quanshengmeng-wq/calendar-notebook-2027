package com.personal.calendarnotebook2027

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction

/**
 * Room entities mirroring the JSON shape used by the desktop app's local SQLite tables
 * (calendar events, notes, day/week notes). Data that is purely device/auth scoped
 * (tokens, workspace id, theme toggles, holiday/lunar asset caches) stays in SharedPreferences.
 */
@Entity(tableName = "events")
data class EventEntity(
    @PrimaryKey val id: String,
    val date: String,
    val title: String,
    val allDay: Boolean,
    val start: String,
    val end: String,
    val notes: String,
    val reminderMin: Int?,
    val updatedAt: String,
    val deletedAt: String?,
    val dirty: Boolean
)

@Entity(tableName = "pages")
data class PageEntity(
    @PrimaryKey val id: String,
    val title: String,
    val content: String,
    val updatedAt: String,
    val deletedAt: String?,
    val dirty: Boolean
)

@Entity(tableName = "day_notes")
data class DayNoteEntity(
    @PrimaryKey val id: String,
    val date: String,
    val content: String,
    val updatedAt: String,
    val deletedAt: String?,
    val dirty: Boolean
)

@Entity(tableName = "week_notes")
data class WeekNoteEntity(
    @PrimaryKey val id: String,
    val weekKey: String,
    val content: String,
    val updatedAt: String,
    val deletedAt: String?,
    val dirty: Boolean
)

@Dao
abstract class AppDao {
    @Query("SELECT * FROM events")
    abstract fun getEvents(): List<EventEntity>

    @Query("SELECT * FROM pages")
    abstract fun getPages(): List<PageEntity>

    @Query("SELECT * FROM day_notes")
    abstract fun getDayNotes(): List<DayNoteEntity>

    @Query("SELECT * FROM week_notes")
    abstract fun getWeekNotes(): List<WeekNoteEntity>

    @Query("DELETE FROM events")
    abstract fun clearEvents()

    @Query("DELETE FROM pages")
    abstract fun clearPages()

    @Query("DELETE FROM day_notes")
    abstract fun clearDayNotes()

    @Query("DELETE FROM week_notes")
    abstract fun clearWeekNotes()

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    abstract fun insertEvents(items: List<EventEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    abstract fun insertPages(items: List<PageEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    abstract fun insertDayNotes(items: List<DayNoteEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    abstract fun insertWeekNotes(items: List<WeekNoteEntity>)

    /** Writes all four content tables in one Room transaction so a crash cannot leave half a snapshot. */
    @Transaction
    open fun replaceLocal(
        events: List<EventEntity>,
        pages: List<PageEntity>,
        dayNotes: List<DayNoteEntity>,
        weekNotes: List<WeekNoteEntity>
    ) {
        clearEvents(); insertEvents(events)
        clearPages(); insertPages(pages)
        clearDayNotes(); insertDayNotes(dayNotes)
        clearWeekNotes(); insertWeekNotes(weekNotes)
    }
}

@Database(
    entities = [EventEntity::class, PageEntity::class, DayNoteEntity::class, WeekNoteEntity::class],
    version = 1,
    exportSchema = false
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun dao(): AppDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun get(context: Context): AppDatabase =
            INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "calendar_notebook.db"
                ).fallbackToDestructiveMigration().build().also { INSTANCE = it }
            }
    }
}
