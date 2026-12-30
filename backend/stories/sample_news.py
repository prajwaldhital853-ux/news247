"""Sample news items for an empty news desk.

The owner asked for news items under News (with Sports inside it) to see how they
look on the floor. They are ordinary rows filed by `News247 Desk` and published at
past moments, so `clock_in` never touches them and no letter is ever triggered.
Seeding only runs when the news desk holds no live news row at all, so an editor's
own desk is never topped up behind their back.
"""

from datetime import timedelta

from django.utils import timezone
from django.utils.text import slugify

from .models import Piece

SAMPLE_NEWS = [
    {
        'subject': 'Politics',
        'title': 'Parliament passes the local finance calendar for 2027/28',
        'dek': 'The vote closed a session that had stalled twice on the same schedule clause.',
        'title_ne': 'संसद्ले २०२७/२८ को स्थानीय वित्त क्यालेन्डर पार्यो',
        'dek_ne': 'एउटै तालिका बुँदामा दुई पटक अल्लिएको अधिवेशनको काम मतदानले टुङ्ग्यायो।',
        'img': 'paliment',
        'place': 'Kathmandu',
        'body': (
            'KATHMANDU: Parliament on Tuesday passed the local finance calendar for 2027/28 after two earlier sittings ended without a vote. The bill fixes the dates on which municipalities must table their budgets, publish their revenue estimates and close their books for audit.\n\n'
            'The clause that held the House up was the deadline for ward offices to submit their expenditure returns to the district coordination committee. An amendment moved by the Finance Committee gives ward offices ten extra days in the first year, a concession the opposition accepted before the division bell rang.\n\n'
            'Municipal associations had argued that late fiscal transfers from Singha Durbar make an earlier local budget impossible to write honestly. Officials from the Ministry of Finance told the committee that conditional grants will now be notified alongside the calendar rather than weeks after it.\n\n'
            'The calendar now goes to the President for authentication and takes effect for the next fiscal year. Municipalities that miss the new dates face having their unspent development grants frozen at the treasury.'
        ),
    },
    {
        'subject': 'Economics',
        'title': 'Himalayan Everest Air adds two weekly Biratnagar rotations',
        'dek': 'The carrier says the extra seats answer domestic demand, not tourist season.',
        'title_ne': 'हिमालयन एभरेस्ट एयरले विराटनगरका दुई साप्ताहिक उडान थप्यो',
        'dek_ne': 'कम्पनी भन्छ, थप सिट आन्तरिक मागको जवाफ हो, पर्यटन मौसमको होइन।',
        'img': 'airport',
        'place': 'Biratnagar',
        'body': (
            'BIRATNAGAR: Himalayan Everest Air will fly two additional weekly rotations between Kathmandu and Biratnagar from the first week of next month, taking its schedule on the eastern trunk route to nine flights a week.\n\n'
            'The carrier said the decision follows load factors above eighty per cent on weekday morning services over the past three months. Its commercial head said the extra seats are aimed at business travellers and families visiting for hospital appointments rather than visitors coming for the autumn trekking season.\n\n'
            'Biratnagar airport handles the second-largest passenger volume outside the capital, and traders in Koshi province have repeatedly asked airlines for later afternoon departures. Both new rotations leave Kathmandu in the late afternoon and return after a forty-minute turnaround.\n\n'
            'Ticket prices on the route have risen steadily since two smaller operators cut frequency last year. The carrier said its introductory fares on the new flights will match its existing advance purchase band.'
        ),
    },
    {
        'subject': 'Society',
        'title': 'Tribhuvan University sets March for the first semester exam',
        'dek': 'Notice went to campuses on Tuesday; the academic calendar is still a month behind.',
        'title_ne': 'त्रिभुवन विश्वविद्यालयले पहिलो सेमेस्टरको परीक्षा मार्चमा तोक्यो',
        'dek_ne': 'मङ्गलबार क्याम्पसलाई सूचना गयो; शैक्षिक क्यालेन्डर अझै एक महिना पछाडि छ।',
        'img': 'exam',
        'place': 'Kathmandu',
        'body': (
            'KATHMANDU: Tribhuvan University has scheduled the first semester examinations of its four-year undergraduate programmes for March after notifying affiliated campuses in a circular issued on Tuesday.\n\n'
            'The examination controller\'s office said the timetable leaves eight clear weeks for campuses to complete remaining practical classes and internal assessments. Several constituent campuses had asked for the date to be fixed before students began booking travel home for the spring holidays.\n\n'
            'Student unions welcomed the notice but said the semester itself started five weeks late, which still compresses teaching into shorter days. Campus chiefs in the Valley have been told to submit their internal marks three weeks before the first paper.\n\n'
            'Examination forms open online later this week and close with a late fee ten days after the regular deadline. Admit cards will be issued through the campuses rather than collected from the central office.'
        ),
    },
    {
        'subject': 'International',
        'title': 'Cross border power trade talks resume in Kathmandu',
        'dek': 'Both sides want the transmission corridor surveyed before the dry season ends.',
        'title_ne': 'काठमाडौँमा सीपारित विद्युत् व्यापार वार्ता फेरि सुरु',
        'dek_ne': 'सुक्खा मौसम सकिन्छ भन्दाअघि प्रसारण गल्लोको सर्वेक्षण दुवै पक्ष चाहन्छन्।',
        'img': 'valley',
        'place': 'Kathmandu',
        'body': (
            'KATHMANDU: Negotiators from Nepal and its southern neighbour resumed talks in Kathmandu on Thursday on the terms for day-ahead electricity trade and the financing of a shared transmission corridor.\n\n'
            'Officials at the meeting said the immediate task is to agree on a joint survey schedule before the dry season ends, when hill roads used by survey crews become difficult to reach again. Both delegations described the discussions as technical rather than political.\n\n'
            'Nepal\'s electricity authority wants clearer rules on how surplus monsoon generation is scheduled into the regional market at short notice, arguing that current approval windows are too slow for run-of-river plants whose output changes with river flow.\n\n'
            'A working group will meet twice more this month to draft the survey protocol. Energy ministry officials said a framework agreement is possible within the quarter if the corridor route is settled without further field changes.'
        ),
    },
    {
        'subject': 'Sports',
        'title': 'A goalless night in Thimphu sends Nepal into the semi-final',
        'dek': 'The draw was enough, because the tie-breaker had already fallen Nepal\'s way on goals scored.',
        'title_ne': 'थिम्फुमा गोलरहित बराबरी, नेपाल सेमिफाइनलमा',
        'dek_ne': 'बराबरी नै पर्याप्त भयो, किनभने प्रहार संख्याको टाइब्रेकर पहिले नै नेपालको पक्षमा थियो।',
        'img': 'queue',
        'place': 'Thimphu',
        'body': (
            'THIMPHU: Nepal played out a goalless draw against the hosts in Thimphu on Sunday evening to reach the semi-finals of the regional championship on the goals-scored tie-breaker.\n\n'
            'The visitors needed only to avoid defeat by two clear goals and spent long stretches defending inside their own penalty area. Goalkeeper Kiran Chemjong produced three second-half saves to keep the clean sheet intact in front of a full Changlimithang crowd.\n\n'
            'Head coach Hari Khadka praised his defenders\' discipline but admitted his side must create more in open play after managing just two shots on target. Nepal finished second in the group with five points, level with the group winners on points and goal difference.\n\n'
            'Nepal will play the group winners from the other bracket in Thursday\'s semi-final. Two defenders who picked up cautions in the group stage are available, having had their single yellow cards wiped under tournament rules.'
        ),
    },
    {
        'subject': 'Sports',
        'title': 'The Kathmandu 10K returns on a route the monsoon left intact',
        'dek': 'Organisers cut two climbs out of the old course and moved the start before six in the morning.',
        'title_ne': 'मनसुनले नबिगारेको बाटोमा काठमाडौं १० के. फर्कियो',
        'dek_ne': 'आयोजकले पुरानो कोर्सका दुई उकाली काटेर सुरुवात बिहान छ बजेअघि सारेका छन्।',
        'img': 'river',
        'place': 'Kathmandu',
        'body': (
            'KATHMANDU: The Kathmandu 10K will return next Sunday on a flatter course along the river corridor after race organisers dropped two steep climbs that had drawn complaints from first-time runners.\n\n'
            'This year\'s route avoids the damaged embankment stretch near Chobhar, which survived the monsoon but was too narrow for a mass start. Organisers have also moved the gun time to 5:50 in the morning so the leading pack finishes before the worst of the traffic builds on city roads.\n\n'
            'Entry stands at 3,200 runners, with places still open in the untimed community wave. A separate two-kilometre family run will start thirty minutes after the main field clears the timing mats.\n\n'
            'Course marshals from the district athletics association will staff sixteen water points along the loop. Municipal crews begin placing barriers at 4am and say the affected junctions will reopen in stages as each wave passes.'
        ),
    },
    {
        'subject': 'Sports',
        'title': "Martyr's Day club football moves to Butwal after a ground dispute",
        'dek': 'The district association and the club never agreed on who pays for the floodlights.',
        'title_ne': 'मैदानको विवादपछि सहिद दिवस क्लब फुटबल बुटवल सारियो',
        'dek_ne': 'प्रकाश व्यवस्थाको खर्च कसले बेहोर्ने भन्ने कुरा जिल्ला संघ र क्लबबीच मिल्न सकेन।',
        'img': 'market',
        'place': 'Butwal',
        'body': (
            'BUTWAL: The Martyr\'s Day club football tournament will be played at the municipal ground in Butwal this year after organisers failed to agree with the district sports association on the cost of floodlights at the customary venue.\n\n'
            'The association had offered its pitch only if the organising club met the full bill for repairing two floodlight towers and hiring generators for evening fixtures. Club officials said the quote pushed their budget beyond what local sponsors had pledged.\n\n'
            'Sixteen clubs from across Lumbini province have confirmed registration for the two-week competition, which keeps its original name and trophy despite the change of ground. The municipal authority has waived ground rent for the group stage and will take a share of gate receipts instead.\n\n'
            'All evening kick-offs have been moved thirty minutes earlier to reduce the number of matches played under lights. Reconstruction work at the original venue is expected to resume after the tournament window closes.'
        ),
    },
    {
        'subject': 'Sports',
        'title': "Nepal name eight first-time caps in the women's sevens squad",
        'dek': 'A month of camp in Kathmandu replaces the tour the budget could not fund.',
        'title_ne': 'महिला सेभन्स टोलीमा आठ पहिलो पटक टोलीमा परेका खेलाडी',
        'dek_ne': 'बजेटले नपुगेको विदेश भ्रमणको सट्टा काठमाडौंमा एक महिनाको क्याम्प राखिएको छ।',
        'img': 'mountain',
        'place': 'Kathmandu',
        'body': (
            'KATHMANDU: Nepal\'s rugby selectors have named eight uncapped players in a twenty-four-woman training squad for the Asian sevens circuit, handing places to several domestic league standouts who had never been called into a national camp.\n\n'
            'The squad was finalised after a three-day trial at the open ground in Lalitpur, where coaches timed repeat sprint drills alongside seven-a-side practice matches. Six senior regulars return from injury, including the captain, who missed last season\'s closing round.\n\n'
            'An overseas training tour planned for January has been cancelled after sponsorship fell short of its target. Team management said the money available will instead fund a four-week residential camp in Kathmandu, with practice matches arranged against provincial men\'s development sides and local clubs.\n\n'
            'The final sixteen-player travelling squad will be announced a week before departure. Selectors said fitness testing and availability across the full tournament weekend would count for more than reputation in the final cut.'
        ),
    },
    {
        'subject': 'Economics',
        'title': 'The regulator tightens two-wheeler loans as consumer credit outgrows deposits',
        'dek': "One income test on the dealer's file, it says, rather than the three that run today.",
        'title_ne': 'निक्षेपभन्दा छिटो बढेको उपभोक्ता ऋणमा नियामकको कडाइ',
        'dek_ne': 'डिलरको फाइलमा अहिले चल्ने तीनको सट्टा एउटै आम्दानी परीक्षण चाहिन्छ, नियामक भन्छ।',
        'img': 'highway',
        'place': 'Kathmandu',
        'body': (
            'KATHMANDU: Nepal Rastra Bank has tightened the rules on two-wheeler loans after consumer lending grew faster than bank deposits for a third straight quarter.\n\n'
            'Under the directive issued to commercial banks and finance companies, borrowers will have to pass a single standard debt-service test on the dealer\'s file rather than the three overlapping checks lenders apply today. The central bank says the aim is to close the gap between what a borrower is assessed for and what a showroom actually finances.\n\n'
            'Banks that exceed the new credit-to-deposit threshold for consumer loans must hold an additional provision against fresh two-wheeler disbursements until their ratio returns inside the limit. Refinancing of existing loans for the same vehicle is barred for six months from disbursement.\n\n'
            'Bankers\' association officials said the single income test simplifies compliance but warned that smaller finance companies could see slower loan growth over the festival quarter. The directive takes effect on the first day of next month.'
        ),
    },
    {
        'subject': 'Society',
        'title': "A Kulekhani intake closes for repair and the valley's dry hours stretch",
        'dek': "The ward offices promise four hours a day where six had begun to arrive.",
        'title_ne': 'कुलेखानीको इनटेल मर्मतका लागि बन्द, उपत्यकाको पानीविहीन घण्टा बढ्यो',
        'dek_ne': 'जुन वडामा पहिले छ घण्टा पानी आउन थालेको थियो, अब चार घण्टाको वाचा गरिएको छ।',
        'img': 'tap',
        'place': 'Kathmandu',
        'body': (
            'KATHMANDU: The main intake at the Kulekhani water treatment line closes for scheduled maintenance this weekend, cutting supply to parts of the valley where households had begun receiving six hours of piped water a day.\n\n'
            'Kathmandu Valley Water Supply Limited said the repair crew will replace a worn valve assembly and inspect two sluice gates over nine days. During the work, affected wards will move onto a rationed timetable of four hours of supply on alternate mornings.\n\n'
            'Ward offices in the southern and western districts began posting the revised rotation notices on their gates on Wednesday. The utility has asked tanker operators serving high-rise housing colonies to register their rates so emergency deliveries are not priced arbitrarily.\n\n'
            'Engineers said the valve replacement has been postponed twice since the monsoon and cannot be deferred again without risking an unplanned shutdown of the line. Normal distribution is scheduled to resume at the end of the maintenance window, subject to reservoir levels.'
        ),
    },
    {
        'subject': 'International',
        'title': 'Raxaul and Birgunj return to the pre-2020 bus timetable',
        'dek': 'Eight crossings a day again; the freight queue at the bridge is still an hour long.',
        'title_ne': 'रक्सौल र बिरगंजबीच सन् २०२० अघिको बस तालिका फर्कियो',
        'dek_ne': 'दिनको आठ सवारी फेरि चलेको छ, तर पुलमा मालवाहकको लाम अझै एक घण्टाको छ।',
        'img': 'bus',
        'place': 'Birgunj',
        'body': (
            'BIRGUNJ: Cross-border bus services between Birgunj and Raxaul are back to the eight daily crossings that ran before 2020 after operators on both sides agreed to restore the afternoon departures.\n\n'
            'The two additional services each way leave from the main bus parks at 4:15pm and 5:40pm, timed for office workers and students who commute across the border. Customs and immigration counters on both sides have extended evening desk staffing by two hours to match.\n\n'
            'Passenger fares stay unchanged, though conductors said passengers must still carry paper identity documents because digital copies are not accepted at the integrated check posts. Weekly passes used by regular commuters will also resume from next week.\n\n'
            'Freight movement has not kept pace with the passenger recovery. Truck queues at the Raxaul bridge still stretch to about an hour at peak hours, a bottleneck customs officials attribute to manual weighing of goods declared at below-threshold values.'
        ),
    },
    {
        'subject': 'Politics',
        'title': "Lalitpur's parties sign a local election accord after eleven rounds",
        'dek': 'The deal settles candidate adjustment in four wards and leaves the mayoral race open.',
        'title_ne': 'एघारौँ चरणपछि ललितपुरका दलहरू स्थानीय निर्वाचन सम्झौतामा',
        'dek_ne': 'एघार चरणको वार्तापछि भएको सम्झौताले चार वडाको उम्मेदवारी मिलाउँछ, मेयरको लडाइँ भने खुलै छोड्छ।',
        'img': 'temple',
        'place': 'Lalitpur',
        'body': (
            'LALITPUR: Four political parties in Lalitpur signed a local election accord late on Thursday after eleven rounds of negotiation, settling candidate adjustment in four municipal wards while leaving the contest for mayor open.\n\n'
            'Under the agreement, sitting ward chairs from two of the parties will not face allied challengers in the wards where they won narrowly last time. In exchange, independent candidates backed by the coalition receive a free run in two wards on the city\'s southern edge.\n\n'
            'Negotiators said the mayoral field was left untouched because none of the parties was willing to withdraw a declared candidate months before nomination papers are due. Youth wings of two parties had threatened to campaign separately if the top post was traded away.\n\n'
            'Election officials in the district said local accords do not bind the ballot once nominations are formally filed. The Election Commission must still register every candidate individually during the nomination window next month.'
        ),
    },
]


SUB_BY_SUBJECT = {
    'Sports': 'Sports',
    'Politics': 'Politics',
    'Economics': 'Business',
    'International': 'World',
    'Society': 'Society',
}


def seed_sample_news():
    if Piece.objects.filter(kind=Piece.KIND_NEWS, deleted_at__isnull=True).exists():
        return 0
    now = timezone.now()
    added = 0
    for i, item in enumerate(SAMPLE_NEWS):
        slug = slugify(item['title'])[:155]
        fields = dict(item)
        fields.update(
            kind=Piece.KIND_NEWS,
            label=Piece.LABEL_NEWS,
            section=SUB_BY_SUBJECT.get(item['subject'], ''),
            tags=[],
            sponsored=False,
            author='NNA Media Desk',
            lang='en',
            mins=3,
            views=0,
            alt=item['title'],
            rank=i + 1,
            published=True,
            archived=False,
            published_at=now - timedelta(hours=(i * 3 + 2)),
        )
        _, created = Piece.objects.get_or_create(slug=slug, defaults=fields)
        if created:
            added += 1
    return added
