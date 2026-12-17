import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/auth.store'
import { useAppStore } from '../store/app.store'
import type { CardWithBalance } from '../types/database'
import { phpApiRequest } from '../lib/api'
import { HideValuesButton, ProfileButton, TabContent, TabHeader } from '../components/app-header'
import { NotificationsButton } from '../components/notifications/NotificationsButton'
import { PixKeysButton } from '../components/pix/PixKeysButton'
import { DashboardStats } from '../components/dashboard/d-stats'
import { DashboardCardsList } from '../components/dashboard/d-cards-list'
import { DashboardUpcomingPayments } from '../components/dashboard/d-upcoming-payments'
import { DashboardPaymentsCalendar } from '../components/dashboard/d-payments-calendar'
import { DashboardSkeleton } from '../components/dashboard/d-skeleton'
import { InstallAppBanner } from '../components/InstallAppBanner'
import { OnboardingModal } from '../components/OnboardingModal'
import { useIsFirstVisitThisSession } from '../hooks/useFirstVisitThisSession'
import { usePrefsStore } from '../store/prefs.store'
import { weekdayLabel } from '../lib/format'
import { monthComparison } from '../lib/month-comparison'
import { fetchReceivables } from '../lib/receivables'

export default function Dashboard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user, isAuthenticated, completeOnboarding } = useAuthStore()
  const showOnboarding = isAuthenticated && user?.onboarding_completed === false
  const {
    cards, setCards, setCategories, setAuthors, monthlyTotals, setMonthlyTotals, setCardOrder, orderedCards, authors,
    bills, setBills, subscriptions, setSubscriptions, receivables, setReceivables,
  } = useAppStore()

  const hadCacheRef = useRef(cards.length > 0)
  const animateOnMount = useIsFirstVisitThisSession('dashboard')

  const [isLoading, setIsLoading] = useState(cards.length === 0)
  const hideValues = usePrefsStore((state) => state.hideValues)

  const activeCards = orderedCards() as CardWithBalance[]
  const ownerAuthor = authors.find((a) => a.is_owner)
  const ownerAuthorId = ownerAuthor?.id

  const totalLimit = activeCards
    .filter((card) => !card.is_shared)
    .reduce((sum, card) => sum + Number(card.card_limit ?? 0), 0)

  useEffect(() => {
    if (!isAuthenticated || !user) {
      navigate('/login')
      return
    }

    const loadInitialData = async () => {
      if (!user?.id) return
      try {
        if (!hadCacheRef.current) setIsLoading(true)
        // "Me devem" vem junto, mas uma falha nele não derruba o resto
        fetchReceivables().then(setReceivables).catch(() => {})
        const [cardsData, categoriesData, authorsData, monthlyTotalsData, cardOrderData, subsData, billsData] = await Promise.all([
          phpApiRequest('cards.php', { method: 'GET' }),
          phpApiRequest('categories.php', { method: 'GET' }),
          phpApiRequest('authors.php', { method: 'GET' }),
          phpApiRequest('invoices.php?action=monthlyTotals', { method: 'GET' }),
          phpApiRequest(`card_order.php?user_id=${user?.id}`, { method: 'GET' }),
          phpApiRequest(`subscriptions.php?user_id=${user?.id}`, { method: 'GET' }),
          phpApiRequest(`bills.php?user_id=${user?.id}`, { method: 'GET' }),
        ])
        setCards(cardsData)
        setCategories(categoriesData)
        setAuthors(authorsData)
        setMonthlyTotals(monthlyTotalsData)
        if (subsData?.success) setSubscriptions(subsData.data ?? [])
        if (billsData?.success) setBills(billsData.data ?? [])
        // cardOrderData = [{ card_id, position }]
        if (Array.isArray(cardOrderData) && cardOrderData.length > 0) {
          setCardOrder(cardOrderData.map((o: { card_id: number }) => o.card_id))
        }
      } catch (error) {
        console.error('Erro ao carregar dados:', error)
      } finally {
        setIsLoading(false)
      }
    }

    loadInitialData()
  }, [isAuthenticated, user, navigate, setCards, setCategories, setAuthors, setMonthlyTotals, setCardOrder, setSubscriptions, setBills, setReceivables])

  const firstName = user?.name?.trim().split(' ')[0] ?? ''

  return (
    <div className="min-h-screen bg-background">
      <TabHeader
        title={firstName ? t('dashboard.greeting', { name: firstName }) : t('dashboard.greetingNoName')}
        subtitle={weekdayLabel()}
        right={(
          <>
            <HideValuesButton />
            <PixKeysButton />
            <NotificationsButton />
            <ProfileButton />
          </>
        )}
      />

      <TabContent>
        {isLoading ? (
          <DashboardSkeleton />
        ) : (
          <>
            <DashboardStats
              totalLimit={totalLimit}
              comparison={monthComparison(activeCards, monthlyTotals, bills, ownerAuthorId)}
              owedToMe={receivables?.total ?? 0}
              hideValues={hideValues}
              subscriptions={subscriptions}
              ownerAuthorId={ownerAuthorId}
              animateOnMount={animateOnMount}
            />

            <DashboardCardsList cards={activeCards} hideValues={hideValues} monthlyTotals={monthlyTotals} animateOnMount={animateOnMount} />

            <DashboardUpcomingPayments
              cards={activeCards}
              monthlyTotals={monthlyTotals}
              bills={bills}
              hideValues={hideValues}
            />

            <DashboardPaymentsCalendar hideValues={hideValues} />
          </>
        )}
      </TabContent>

      {showOnboarding && <OnboardingModal onComplete={completeOnboarding} />}

      {!showOnboarding && <InstallAppBanner />}
    </div>
  )
}
